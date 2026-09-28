import { Boom } from '@hapi/boom'
import { promises as fs } from 'fs'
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

class WAService {
	private sock: WASocket | null = null
	private qrCodeBase64: string | null = null
	private qrCodeText: string | null = null
	private status: 'disconnected' | 'connecting' | 'qr_ready' | 'connected' = 'disconnected'
	private msgRetryCounterCache = createMemoryCache()

	public async init(): Promise<void> {
		this.status = 'connecting'

		if (isMySQLConfigured()) {
			logger.info('MySQL persistence detected. Checking/restoring session from database...')
			await restoreSessionFromMySQL(getAuthFolder())
		} else {
			logger.info('Using Local File Auth State Storage')
		}

		const { state, saveCreds } = await useMultiFileAuthState(getAuthFolder())

		let version: [number, number, number] = [2, 3000, 1015901307]
		try {
			const fetched = await fetchLatestBaileysVersion()
			version = fetched.version
		} catch (err) {
			logger.warn({ err }, 'Failed to fetch latest WA version, using fallback version')
		}

		this.sock = makeWASocket({
			version,
			logger,
			waWebSocketUrl: process.env.SOCKET_URL ?? DEFAULT_CONNECTION_CONFIG.waWebSocketUrl,
			auth: {
				creds: state.creds,
				keys: makeCacheableSignalKeyStore(state.keys, logger)
			},
			msgRetryCounterCache: this.msgRetryCounterCache,
			generateHighQualityLinkPreview: true
		})

		this.sock.ev.process(async events => {
			if (events['connection.update']) {
				const update = events['connection.update']
				const { connection, lastDisconnect, qr } = update

				if (qr) {
					try {
						this.qrCodeBase64 = await QRCode.toDataURL(qr)
						this.qrCodeText = await QRCode.toString(qr, { type: 'utf8' })
						this.status = 'qr_ready'
						logger.info('New QR Code generated')
					} catch (err) {
						logger.error({ err }, 'Failed to convert QR to DataURL')
					}
				}

				if (connection === 'open') {
					this.status = 'connected'
					this.qrCodeBase64 = null
					this.qrCodeText = null
					const info = this.getConnectedUserInfo()
					logger.info({ user: this.sock?.user }, 'WhatsApp Connection Opened Successfully')

					if (isMySQLConfigured()) {
						void syncAuthFolderToMySQL(getAuthFolder())
					}
				}

				if (connection === 'close') {
					this.status = 'disconnected'
					const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode
					const shouldReconnect = statusCode !== DisconnectReason.loggedOut

					logger.warn({ statusCode, shouldReconnect }, 'Connection closed')

					if (shouldReconnect) {
						void this.init()
					} else {
						logger.info('Logged out. Cleaning up session auth...')
						await this.clearAuth()
						void this.init()
					}
				}
			}

			if (events['creds.update']) {
				await saveCreds()
				if (isMySQLConfigured()) {
					void syncAuthFolderToMySQL(getAuthFolder())
				}
			}
		})
	}

	private getConnectedUserInfo() {
		if (this.status !== 'connected' || !this.sock?.user) {
			return null
		}

		const userObj = this.sock.user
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

	public getStatus(sessionName = 'default') {
		const isConn = this.status === 'connected' && Boolean(this.sock?.user)
		const info = this.getConnectedUserInfo()

		if (isConn && info) {
			return {
				connected: true,
				status: 'CONNECTED',
				authenticated: true,
				message: 'Session is already authenticated',
				session: sessionName,
				name: info.name,
				number: info.number,
				user: info.user
			}
		}

		return {
			connected: false,
			status: this.status === 'qr_ready' ? 'QR_READY' : this.status === 'connecting' ? 'CONNECTING' : 'DISCONNECTED',
			authenticated: false,
			message: this.status === 'qr_ready' ? 'Scan QR code with WhatsApp' : 'Session is not connected',
			session: sessionName,
			name: null,
			number: null,
			user: null
		}
	}

	public getQrStatus(sessionName = 'default') {
		const statusObj = this.getStatus(sessionName)
		if (statusObj.connected) {
			return {
				...statusObj,
				qr: null,
				qrText: null
			}
		}

		return {
			...statusObj,
			qr: this.qrCodeBase64,
			qrText: this.qrCodeText
		}
	}

	public async validateAndGetJid(number: string): Promise<{ jid: string; cleanNumber: string }> {
		if (!this.sock || this.status !== 'connected') {
			throw new Boom('WhatsApp client is not connected', { statusCode: 400 })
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
			const onWaList = await this.sock.onWhatsApp(cleanNumber)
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

	public async sendMessage(number: string, message: string) {
		let cleanNum = number
		try {
			const { jid, cleanNumber } = await this.validateAndGetJid(number)
			cleanNum = cleanNumber

			const result = await this.sock!.sendMessage(jid, { text: message })
			if (!result?.key?.id) {
				throw new Boom('Failed to send message: WhatsApp server did not accept message', { statusCode: 500 })
			}

			return {
				success: true,
				messageId: result.key.id,
				status: 'sent',
				to: cleanNum
			}
		} catch (err: unknown) {
			throw err
		}
	}

	public async sendBulkMessage(numbers: string[], message: string, delayMs = 2000) {
		if (!this.sock || this.status !== 'connected') {
			throw new Boom('WhatsApp client is not connected', { statusCode: 400 })
		}

		const results: Array<{ number: string; status: 'sent' | 'failed'; messageId?: string; error?: string }> = []

		for (let i = 0; i < numbers.length; i++) {
			const num = numbers[i]
			if (!num) continue

			try {
				const res = await this.sendMessage(num, message)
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
			results
		}
	}

	private async sendSingleMediaItem(jid: string, type: 'image' | 'video' | 'document', media: MediaItem) {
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

		const result = await this.sock!.sendMessage(jid, mediaContent as Parameters<WASocket['sendMessage']>[1])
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
		if (!this.sock || this.status !== 'connected') {
			throw new Boom('WhatsApp client is not connected', { statusCode: 400 })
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
				const validated = await this.validateAndGetJid(num)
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
					const result = await this.sendSingleMediaItem(jid, type, media)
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
				session: sessionName
			}
		}

		return {
			success: sentCount > 0,
			message: `${mediaLabel}(s) processed`,
			total: totalItemsCount,
			sentCount,
			failedCount,
			results,
			session: sessionName
		}
	}

	public async logout() {
		if (this.sock) {
			try {
				await this.sock.logout()
			} catch (err) {
				logger.warn({ err }, 'Error during logout')
			}
		}

		await this.clearAuth()
		void this.init()
	}

	private async clearAuth() {
		try {
			await fs.rm(path.resolve(getAuthFolder()), { recursive: true, force: true })
			logger.info('Auth state directory cleared')
		} catch (err) {
			logger.error({ err }, 'Failed to clear auth directory')
		}

		if (isMySQLConfigured()) {
			await clearMySQLAuth()
		}
	}
}

export const waService = new WAService()
