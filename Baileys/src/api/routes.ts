import { Boom } from '@hapi/boom'
import { type Request, type Response, Router } from 'express'
import multer from 'multer'
import { parseMediaPayload } from './mediaUtils.js'
import { waService } from './waService.js'

export const apiRouter = Router()

// Configure Multer for in-memory multipart uploads
const upload = multer({
	storage: multer.memoryStorage(),
	limits: { fileSize: 100 * 1024 * 1024 } // 100MB max per file
})

const uploadFields = upload.any()

const getSessionName = (req: Request): string => {
	const paramSess = req.params?.session
	const querySess = req.query?.session
	const bodySess = req.body?.session
	if (typeof paramSess === 'string' && paramSess.trim()) return paramSess.trim()
	if (typeof querySess === 'string' && querySess.trim()) return querySess.trim()
	if (typeof bodySess === 'string' && bodySess.trim()) return bodySess.trim()
	return 'default'
}

// GET /api/qr, /api/connect, /api/frontend/qr -> Returns QR or Status
const handleQrTextOrJson = (req: Request, res: Response) => {
	const session = getSessionName(req)
	const status = waService.getQrStatus(session)

	if (req.query.format === 'json' || req.headers.accept?.includes('application/json')) {
		return res.json(status)
	}

	if (status.authenticated) {
		return res.type('text/plain').send('✅ WhatsApp Connected!\nUser: ' + (status.number || 'N/A'))
	}

	if (!status.qrText) {
		return res.type('text/plain').send('⏳ Generating QR Code... Please refresh in a few seconds.')
	}

	return res.type('text/plain').send(status.qrText)
}

apiRouter.get('/qr', handleQrTextOrJson)
apiRouter.get('/connect', handleQrTextOrJson)
apiRouter.get('/frontend/qr', handleQrTextOrJson)

// GET /api/status, /api/frontend/status, /api/:session/check-connection-session, /api/:session/status
const handleStatusJson = (req: Request, res: Response) => {
	const session = getSessionName(req)
	const status = waService.getStatus(session)
	return res.json({
		success: true,
		...status
	})
}

apiRouter.get('/status', handleStatusJson)
apiRouter.get('/frontend/status', handleStatusJson)
apiRouter.get('/:session/check-connection-session', handleStatusJson)
apiRouter.get('/:session/status', handleStatusJson)

// Photo / Image Handler
const handleSendPhoto = async (req: Request, res: Response) => {
	try {
		const parsed = await parseMediaPayload(req, 'image', getSessionName(req))
		const result = await waService.sendMedia('image', parsed.numbers, parsed.mediaItems, parsed.delayMs, parsed.session)
		return res.json(result)
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/send-photo', uploadFields, handleSendPhoto)
apiRouter.post('/send-image', uploadFields, handleSendPhoto)
apiRouter.post('/frontend/send-photo', uploadFields, handleSendPhoto)
apiRouter.post('/frontend/send-image', uploadFields, handleSendPhoto)
apiRouter.post('/:session/send-photo', uploadFields, handleSendPhoto)
apiRouter.post('/:session/send-image', uploadFields, handleSendPhoto)

// Video Handler
const handleSendVideo = async (req: Request, res: Response) => {
	try {
		const parsed = await parseMediaPayload(req, 'video', getSessionName(req))
		const result = await waService.sendMedia('video', parsed.numbers, parsed.mediaItems, parsed.delayMs, parsed.session)
		return res.json(result)
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/send-video', uploadFields, handleSendVideo)
apiRouter.post('/frontend/send-video', uploadFields, handleSendVideo)
apiRouter.post('/:session/send-video', uploadFields, handleSendVideo)

// Document / File Handler (PDF, Excel, CSV, Word, ZIP, etc.)
const handleSendDocument = async (req: Request, res: Response) => {
	try {
		const parsed = await parseMediaPayload(req, 'document', getSessionName(req))
		const result = await waService.sendMedia(
			'document',
			parsed.numbers,
			parsed.mediaItems,
			parsed.delayMs,
			parsed.session
		)
		return res.json(result)
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/send-document', uploadFields, handleSendDocument)
apiRouter.post('/send-file', uploadFields, handleSendDocument)
apiRouter.post('/frontend/send-document', uploadFields, handleSendDocument)
apiRouter.post('/frontend/send-file', uploadFields, handleSendDocument)
apiRouter.post('/:session/send-document', uploadFields, handleSendDocument)
apiRouter.post('/:session/send-file', uploadFields, handleSendDocument)

// POST /api/send-message -> Send single text message
const handleSendMessage = async (req: Request, res: Response) => {
	try {
		const { number, phone, message, caption } = req.body || {}
		const targetNumber = number || phone
		const msgText = message || caption

		if (!targetNumber || !msgText) {
			throw new Boom('Both "number" (or "phone") and "message" (or "caption") fields are required in JSON body', {
				statusCode: 400
			})
		}

		const session = getSessionName(req)
		const result = await waService.sendMessage(String(targetNumber), String(msgText), session)
		return res.json(result)
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/send-message', handleSendMessage)
apiRouter.post('/frontend/send-message', handleSendMessage)
apiRouter.post('/:session/send-message', handleSendMessage)

// Catch GET requests to /send-message to give a clear error message
apiRouter.get('/send-message', (_req: Request, res: Response) => {
	return res.status(405).json({
		success: false,
		error: 'HTTP GET is not supported for /api/send-message. Please use POST method with a JSON body.'
	})
})

// POST /api/send-bulk -> Send bulk text messages with delay
const handleSendBulk = async (req: Request, res: Response) => {
	try {
		const { numbers, number, phone, message, caption, delayMs } = req.body || {}
		let targetNumbers: string[] = []

		if (Array.isArray(numbers)) {
			targetNumbers = numbers.map(n => String(n).trim()).filter(Boolean)
		} else if (typeof numbers === 'string' && numbers.trim()) {
			targetNumbers = numbers
				.split(',')
				.map(n => n.trim())
				.filter(Boolean)
		} else if (number || phone) {
			const single = String(number || phone).trim()
			if (single) targetNumbers = [single]
		}

		const msgText = message || caption

		if (targetNumbers.length === 0 || !msgText) {
			throw new Boom(
				'"numbers" must be a non-empty array (or comma-separated string) and "message" is required in JSON body',
				{ statusCode: 400 }
			)
		}

		const session = getSessionName(req)
		const result = await waService.sendBulkMessage(targetNumbers, String(msgText), delayMs, session)
		return res.json(result)
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/send-bulk', handleSendBulk)
apiRouter.post('/frontend/send-bulk', handleSendBulk)
apiRouter.post('/:session/send-bulk', handleSendBulk)

// Catch GET requests to /send-bulk to give a clear error message
apiRouter.get('/send-bulk', (_req: Request, res: Response) => {
	return res.status(405).json({
		success: false,
		error: 'HTTP GET is not supported for /api/send-bulk. Please use POST method with a JSON body.'
	})
})

// POST /api/logout -> Logout & reset auth state
const handleLogout = async (req: Request, res: Response) => {
	try {
		const session = getSessionName(req)
		await waService.logout(session)
		return res.json({
			success: true,
			message: `Session '${session}' logged out successfully. Auth state cleared.`
		})
	} catch (err: unknown) {
		const boomErr = err as Boom & { message?: string }
		const statusCode = boomErr?.output?.statusCode || 500
		return res.status(statusCode).json({
			success: false,
			error: boomErr?.message || 'Internal server error'
		})
	}
}

apiRouter.post('/logout', handleLogout)
apiRouter.post('/frontend/logout', handleLogout)
apiRouter.post('/:session/logout', handleLogout)
