import { Boom } from '@hapi/boom'
import { existsSync, promises as fs } from 'fs'
import path from 'path'
import P from 'pino'
import QRCode from 'qrcode'
import makeWASocket, {
	type AuthenticationState,
	type CacheStore,
	DEFAULT_CONNECTION_CONFIG,
	DisconnectReason,
	fetchLatestBaileysVersion,
	jidNormalizedUser,
	makeCacheableSignalKeyStore,
	useMultiFileAuthState,
	type WASocket
} from '../index.js'
import type { MediaItem } from './mediaUtils.js'
import {
	clearMySQLAuth,
	isMySQLConfigured,
	restoreSessionFromMySQL,
	syncAuthFolderToMySQL
} from './mysqlAuthSync.js'

const getAuthFolder = () => process.env.AUTH_FOLDER || 'baileys_auth_info'

const logger = P({
	level: 'info',
	transport: {
		target: 'pino-pretty',
		options: { colorize: true }
	}
})

const createMemoryCache = (): CacheStore => {
	const map = new Map<string, unknown>()
	return {
		get: <T>(key: string) => map.get(key) as T | undefined,
		set: (key, value) => {
			map.set(key, value)
		},
		del: key => {
			map.delete(key)
		},
		flushAll: () => {
			map.clear()
		}
	}
}

interface SessionContext {
	sessionName: string
	sock: WASocket | null
	qrCodeBase64: string | null
	qrCodeText: string | null
	status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected'
	msgRetryCounterCache: CacheStore
	authFolder: string
}

class WAService {
	private sessions = new Map<string, SessionContext>()

	private getOrCreateSession(sessionName = 'default'): SessionContext {
		const sName = sessionName || 'default'
		let session = this.sessions.get(sName)
		if (!session) {
			const authFolder = sName === 'default'
				? getAuthFolder()
				: path.join(getAuthFolder(), sName)
			session = {
				sessionName: sName,
				sock: null,
				qrCodeBase64: null,
				qrCodeText: null,
				status: 'disconnected',
				msgRetryCounterCache: createMemoryCache(),
				authFolder
			}
			this.sessions.set(sName, session)
		}
		return session
	}

	public async init(sessionName = 'default'): Promise<void> {
		const session = this.getOrCreateSession(sessionName)
		if (session.status === 'connecting' || session.status === 'connected') {
			return
		}

		session.status = 'connecting'

		if (session.sessionName === 'default' && isMySQLConfigured()) {
			logger.info('MySQL persistence detected. Checking/restoring session from database...')
			await restoreSessionFromMySQL(session.authFolder)
		} else {
			logger.info(`Using Local File Auth State Storage for session '${session.sessionName}' (${session.authFolder})`)
		}

		const { state, saveCreds } = await useMultiFileAuthState(session.authFolder)

		let version: [number, number, number] = [2, 3000, 1015901307]
		try {
			const fetched = await fetchLatestBaileysVersion()
			version = fetched.version
		} catch (err) {
			logger.warn({ err }, 'Failed to fetch latest WA version, using fallback version')
		}

		session.sock = makeWASocket({
			version,
			logger,
			waWebSocketUrl: process.env.SOCKET_URL ?? DEFAULT_CONNECTION_CONFIG.waWebSocketUrl,
			auth: {
				creds: state.creds,
				keys: makeCacheableSignalKeyStore(state.keys, logger)
			},
			msgRetryCounterCache: session.msgRetryCounterCache,
			generateHighQualityLinkPreview: true
		})

		session.sock.ev.process(async events => {
			if (events['connection.update']) {
				const update = events['connection.update']
				const { connection, lastDisconnect, qr } = update

				if (qr) {
					try {
						session.qrCodeBase64 = await QRCode.toDataURL(qr)
						session.qrCodeText = await QRCode.toString(qr, { type: 'utf8' })
						session.status = 'qr_ready'
						logger.info(`[Session: ${session.sessionName}] New QR Code generated`)
					} catch (err) {
						logger.error({ err }, `[Session: ${session.sessionName}] Failed to convert QR to DataURL`)
					}
				}

				if (connection === 'open') {
					session.status = 'connected'
					session.qrCodeBase64 = null
					session.qrCodeText = null
					logger.info({ user: session.sock?.user }, `[Session: ${session.sessionName}] WhatsApp Connection Opened Successfully`)

					if (session.sessionName === 'default' && isMySQLConfigured()) {
						void syncAuthFolderToMySQL(session.authFolder)
					}
				}

				if (connection === 'close') {
					session.status = 'disconnected'
					const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode
					const shouldReconnect = statusCode !== DisconnectReason.loggedOut

					logger.warn({ statusCode, shouldReconnect }, `[Session: ${session.sessionName}] Connection closed`)

					if (shouldReconnect) {
						void this.init(session.sessionName)
					} else {
						logger.info(`[Session: ${session.sessionName}] Logged out. Cleaning up session auth...`)
						await this.clearAuth(session.sessionName)
						void this.init(session.sessionName)
					}
				}
			}

			if (events['creds.update']) {
				await saveCreds()
				if (session.sessionName === 'default' && isMySQLConfigured()) {
					void syncAuthFolderToMySQL(session.authFolder)
				}
			}
		})
	}

	private getConnectedUserInfo(sessionName = 'default') {
		const session = this.sessions.get(sessionName)
		if (!session || session.status !== 'connected' || !session.sock?.user) {
			return null
		}

		const userObj = session.sock.user
		const rawId = userObj.id || ''
		const cleanNumber = userObj.phoneNumber
			? userObj.phoneNumber.replace(/[^0-9]/g, '')
			: jidNormalizedUser(rawId).split('@')[0] || ''

		const userRecord = userObj as unknown as Record<string, string | undefined>
		const name =
			userObj.name || userObj.notify || userObj.verifiedName || userRecord.pushName || cleanNumber || 'WhatsApp User'

		const wid = cleanNumber ? `${cleanNumber}@c.us` : rawId ? rawId.replace('@s.whatsapp.net', '@c.us') : ''
		const platform = userRecord.platform || 'android'

		return {
			name,
			number: cleanNumber,
			user: {
				name,
				number: cleanNumber,
				wid,
				platform
			}
		}
	}

	public async autoRestoreSessions(): Promise<void> {
		try {
			const baseFolder = getAuthFolder()
			if (!existsSync(baseFolder)) return

			if (existsSync(path.join(baseFolder, 'creds.json'))) {
				logger.info('Auto-restoring default session from disk...')
				void this.init('default')
			}

			const entries = await fs.readdir(baseFolder, { withFileTypes: true })
			for (const entry of entries) {
				if (entry.isDirectory()) {
					const credsPath = path.join(baseFolder, entry.name, 'creds.json')
					if (existsSync(credsPath)) {
						logger.info(`Auto-restoring user session '${entry.name}' from disk...`)
						void this.init(entry.name)
					}
				}
			}
		} catch (err) {
			logger.warn({ err }, 'Error during autoRestoreSessions')
		}
	}

	public getStatus(sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.getOrCreateSession(sName)

		if (session.status === 'disconnected') {
			const credsPath = path.join(session.authFolder, 'creds.json')
			if (existsSync(credsPath)) {
				logger.info(`Credentials found on disk for session '${sName}', auto-initiating connection...`)
				void this.init(sName)
			}
		}

		const isConn = session ? (session.status === 'connected' && Boolean(session.sock?.user)) : false
		const info = this.getConnectedUserInfo(sName)

		if (isConn && info) {
			return {
				connected: true,
				status: 'CONNECTED',
				authenticated: true,
				message: 'Session is already authenticated',
				session: sName,
				name: info.name,
				number: info.number,
				user: info.user
			}
		}

		const currentStatus = session ? session.status : 'disconnected'

		return {
			connected: false,
			status: currentStatus === 'qr_ready' ? 'QR_READY' : currentStatus === 'connecting' ? 'CONNECTING' : 'DISCONNECTED',
			authenticated: false,
			message: currentStatus === 'qr_ready' ? 'Scan QR code with WhatsApp' : 'Session is not connected',
			session: sName,
			name: null,
			number: null,
			user: null
		}
	}

	public getQrStatus(sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.getOrCreateSession(sName)

		if (session.status === 'disconnected') {
			void this.init(sName)
		}

		const statusObj = this.getStatus(sName)
		if (statusObj.connected) {
			return {
				...statusObj,
				qr: null,
				qrText: null
			}
		}

		return {
			...statusObj,
			qr: session.qrCodeBase64,
			qrText: session.qrCodeText
		}
	}

	public async validateAndGetJid(number: string, sessionName = 'default'): Promise<{ jid: string; cleanNumber: string }> {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (!session || !session.sock || session.status !== 'connected') {
			throw new Boom(`WhatsApp client is not connected for session '${sName}'`, { statusCode: 400 })
		}

		let cleanNumber = number.trim()
		if (cleanNumber.includes('@g.us')) {
			return { jid: cleanNumber, cleanNumber: cleanNumber.split('@')[0] || cleanNumber }
		}

		cleanNumber = cleanNumber.replace(/[^0-9]/g, '')
		if (!cleanNumber || cleanNumber.length < 7 || cleanNumber.length > 15) {
			throw new Boom(
				`Invalid phone number format: '${number}'. Phone numbers must include country code and be 7-15 digits (e.g. 919876543210)`,
				{ statusCode: 400 }
			)
		}

		try {
			const onWaList = await session.sock.onWhatsApp(cleanNumber)
			const onWa = onWaList?.[0]
			if (!onWa?.exists || !onWa?.jid) {
				throw new Boom(`Phone number '${cleanNumber}' is not registered on WhatsApp`, { statusCode: 400 })
			}

			return { jid: jidNormalizedUser(onWa.jid), cleanNumber }
		} catch (err) {
			if (err instanceof Boom) {
				throw err
			}

			logger.warn({ err, cleanNumber }, 'onWhatsApp query failed, falling back to normalized JID')
			const rawJid = `${cleanNumber}@s.whatsapp.net`
			return { jid: jidNormalizedUser(rawJid), cleanNumber }
		}
	}

	public async sendMessage(number: string, message: string, sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (!session || !session.sock || session.status !== 'connected') {
			throw new Boom(`WhatsApp client is not connected for session '${sName}'`, { statusCode: 400 })
		}

		let cleanNum = number
		try {
			const { jid, cleanNumber } = await this.validateAndGetJid(number, sName)
			cleanNum = cleanNumber

			const result = await session.sock.sendMessage(jid, { text: message })
			if (!result?.key?.id) {
				throw new Boom('Failed to send message: WhatsApp server did not accept message', { statusCode: 500 })
			}

			return {
				success: true,
				messageId: result.key.id,
				status: 'sent',
				to: cleanNum,
				session: sName
			}
		} catch (err: unknown) {
			throw err
		}
	}

	public async sendBulkMessage(numbers: string[], message: string, delayMs = 2000, sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (!session || !session.sock || session.status !== 'connected') {
			throw new Boom(`WhatsApp client is not connected for session '${sName}'`, { statusCode: 400 })
		}

		const results: Array<{ number: string; status: 'sent' | 'failed'; messageId?: string; error?: string }> = []

		for (let i = 0; i < numbers.length; i++) {
			const num = numbers[i]
			if (!num) continue

			try {
				const res = await this.sendMessage(num, message, sName)
				results.push({
					number: num,
					status: 'sent',
					messageId: res.messageId ?? undefined
				})
			} catch (err: unknown) {
				const errorMsg = (err as Boom)?.message || (err as Error)?.message || 'Failed to send'
				results.push({
					number: num,
					status: 'failed',
					error: errorMsg
				})
			}

			if (i < numbers.length - 1 && delayMs > 0) {
				await new Promise(resolve => setTimeout(resolve, delayMs))
			}
		}

		const sentCount = results.filter(r => r.status === 'sent').length
		const failedCount = results.filter(r => r.status === 'failed').length

		return {
			success: sentCount > 0,
			total: numbers.length,
			sentCount,
			failedCount,
			results,
			session: sName
		}
	}

	private async sendSingleMediaItem(jid: string, type: 'image' | 'video' | 'document', media: MediaItem, sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (!session || !session.sock) {
			throw new Boom(`WhatsApp client is not connected for session '${sName}'`, { statusCode: 400 })
		}

		const mediaContent: Record<string, unknown> = {
			caption: media.caption
		}

		if (type === 'image') {
			mediaContent.image = media.buffer
			if (media.mimetype) {
				mediaContent.mimetype = media.mimetype
			}
		} else if (type === 'video') {
			mediaContent.video = media.buffer
			if (media.mimetype) {
				mediaContent.mimetype = media.mimetype
			}
		} else if (type === 'document') {
			mediaContent.document = media.buffer
			mediaContent.fileName = media.filename || 'document.pdf'
			if (media.mimetype) {
				mediaContent.mimetype = media.mimetype
			}
		}

		const result = await session.sock.sendMessage(jid, mediaContent as Parameters<WASocket['sendMessage']>[1])
		if (!result?.key?.id) {
			throw new Boom('Failed to send media: WhatsApp server did not accept media message', { statusCode: 500 })
		}

		return result
	}

	public async sendMedia(
		type: 'image' | 'video' | 'document',
		numbers: string[],
		mediaItems: MediaItem[],
		delayMs = 1000,
		sessionName = 'default'
	) {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (!session || !session.sock || session.status !== 'connected') {
			throw new Boom(`WhatsApp client is not connected for session '${sName}'`, { statusCode: 400 })
		}

		const results: Array<{
			number: string
			status: 'sent' | 'failed'
			messageId?: string
			error?: string
			mediaIndex?: number
		}> = []

		let totalItemsCount = 0
		const isSingleSend = numbers.length === 1 && mediaItems.length === 1

		for (const num of numbers) {
			let jid: string
			let cleanNumber: string

			try {
				const validated = await this.validateAndGetJid(num, sName)
				jid = validated.jid
				cleanNumber = validated.cleanNumber
			} catch (err: unknown) {
				if (isSingleSend) {
					throw err
				}

				const errorMsg = (err as Error)?.message || 'Invalid number'
				results.push({
					number: num,
					status: 'failed',
					error: errorMsg
				})
				continue
			}

			for (let mIdx = 0; mIdx < mediaItems.length; mIdx++) {
				const media = mediaItems[mIdx]
				if (!media) continue

				try {
					const result = await this.sendSingleMediaItem(jid, type, media, sName)
					results.push({
						number: cleanNumber,
						status: 'sent',
						messageId: result?.key.id ?? undefined,
						mediaIndex: mIdx
					})
				} catch (err: unknown) {
					if (isSingleSend) {
						throw err
					}

					const errorMsg = (err as Error)?.message || 'Failed to send media'
					results.push({
						number: cleanNumber,
						status: 'failed',
						error: errorMsg,
						mediaIndex: mIdx
					})
				}

				totalItemsCount++
				if (delayMs > 0) {
					await new Promise(resolve => setTimeout(resolve, delayMs))
				}
			}
		}

		const sentCount = results.filter(r => r.status === 'sent').length
		const failedCount = results.filter(r => r.status === 'failed').length
		const mediaLabel = type === 'image' ? 'Photo' : type === 'video' ? 'Video' : 'Document'

		if (isSingleSend && results.length === 1 && results[0]?.status === 'sent') {
			return {
				success: true,
				message: `${mediaLabel} sent successfully`,
				status: 'sent',
				messageId: results[0].messageId ?? undefined,
				to: results[0].number,
				session: sName
			}
		}

		return {
			success: sentCount > 0,
			message: `${mediaLabel}(s) processed`,
			total: totalItemsCount,
			sentCount,
			failedCount,
			results,
			session: sName
		}
	}

	public async logout(sessionName = 'default') {
		const sName = sessionName || 'default'
		const session = this.sessions.get(sName)
		if (session?.sock) {
			try {
				await session.sock.logout()
			} catch (err) {
				logger.warn({ err }, `[Session: ${sName}] Error during logout`)
			}
		}

		await this.clearAuth(sName)
		if (session) {
			session.status = 'disconnected'
			session.sock = null
			session.qrCodeBase64 = null
			session.qrCodeText = null
		}
	}

	private async clearAuth(sessionName = 'default') {
		const sName = sessionName || 'default'
		const targetFolder = sName === 'default'
			? path.resolve(getAuthFolder())
			: path.resolve(path.join(getAuthFolder(), sName))
		try {
			await fs.rm(targetFolder, { recursive: true, force: true })
			logger.info(`[Session: ${sName}] Auth state directory cleared (${targetFolder})`)
		} catch (err) {
			logger.error({ err }, `[Session: ${sName}] Failed to clear auth directory`)
		}

		if (sName === 'default' && isMySQLConfigured()) {
			await clearMySQLAuth()
		}
	}
}

export const waService = new WAService()
