import { Boom } from '@hapi/boom'
import { promises as fs } from 'fs'
import path from 'path'

export interface MediaItem {
	buffer: Buffer
	mimetype?: string
	filename: string
	caption?: string
}

export interface ParsedMediaPayload {
	numbers: string[]
	mediaItems: MediaItem[]
	delayMs: number
	session: string
}

export function extractNumbers(body: Record<string, any>): string[] {
	const rawNumber = body.number ?? body.phone
	if (!rawNumber) {
		throw new Boom('Field "number" or "phone" is required', { statusCode: 400 })
	}

	const rawArray = Array.isArray(rawNumber) ? rawNumber : [rawNumber]
	const numbers = rawArray
		.map((n: unknown) => (typeof n === 'string' || typeof n === 'number' ? String(n).trim() : ''))
		.filter(Boolean)

	if (numbers.length === 0) {
		throw new Boom('No valid recipient numbers provided', { statusCode: 400 })
	}

	return numbers
}

const MIME_TYPES: Record<string, string> = {
	'.pdf': 'application/pdf',
	'.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
	'.xls': 'application/vnd.ms-excel',
	'.csv': 'text/csv',
	'.doc': 'application/msword',
	'.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
	'.txt': 'text/plain',
	'.zip': 'application/zip',
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.mp4': 'video/mp4'
}

function getMimeTypeFromFilename(filename: string): string | undefined {
	const ext = path.extname(filename).toLowerCase()
	return MIME_TYPES[ext]
}

export async function parseMediaFromSource(
	source: { path?: string; base64?: string; buffer?: Buffer; mimetype?: string; filename?: string; caption?: string },
	defaultFilename: string,
	fallbackCaption?: string
): Promise<MediaItem> {
	let buffer: Buffer | null = null
	let mimetype = source.mimetype
	let filename = source.filename || defaultFilename
	const caption = source.caption || fallbackCaption

	if (source.buffer) {
		buffer = source.buffer
	} else if (source.base64) {
		const cleanBase64 = source.base64.replace(/^data:[^;]+;base64,/, '')
		const match = source.base64.match(/^data:([^;]+);base64,/)
		if (match?.[1]) {
			mimetype = match[1]
		}

		buffer = Buffer.from(cleanBase64, 'base64')
	} else if (source.path) {
		if (source.path.startsWith('http://') || source.path.startsWith('https://')) {
			const res = await fetch(source.path)
			if (!res.ok) {
				throw new Boom(`Failed to fetch media from URL: ${source.path}`, { statusCode: 400 })
			}

			const arrayBuf = await res.arrayBuffer()
			buffer = Buffer.from(arrayBuf)
			const headerMime = res.headers.get('content-type')
			if (headerMime) {
				mimetype = headerMime
			}

			try {
				const urlFilename = path.basename(new URL(source.path).pathname)
				if (urlFilename?.includes('.')) {
					filename = urlFilename
				}
			} catch {
				// Keep default filename if URL parsing fails
			}
		} else {
			// Local file path
			buffer = await fs.readFile(source.path)
			filename = path.basename(source.path)
		}
	}

	if (!buffer || buffer.length === 0) {
		throw new Boom('Invalid media input: Could not load media buffer from provided file, path, or base64', {
			statusCode: 400
		})
	}

	if (!mimetype || mimetype === 'application/octet-stream') {
		mimetype = getMimeTypeFromFilename(filename) || mimetype
	}

	return {
		buffer,
		mimetype,
		filename,
		caption
	}
}

export async function parseMediaPayload(
	req: {
		body: Record<string, any>
		file?: Express.Multer.File
		files?: Express.Multer.File[] | Record<string, Express.Multer.File[]>
	},
	mediaType: 'image' | 'video' | 'document',
	paramsSession?: string
): Promise<ParsedMediaPayload> {
	const body = req.body || {}
	const numbers = extractNumbers(body)
	const globalCaption = body.caption ?? body.message
	const defaultFilename =
		body.filename || (mediaType === 'image' ? 'image.png' : mediaType === 'video' ? 'video.mp4' : 'document.pdf')
	const delayMs = typeof body.delayMs !== 'undefined' ? parseInt(String(body.delayMs), 10) : 1000
	const session = (paramsSession && paramsSession !== 'default') ? paramsSession : (body.session || paramsSession || 'default')

	const mediaItems: MediaItem[] = []

	// 1. Files uploaded via Multer (Form-Data)
	const uploadedFiles: Express.Multer.File[] = []
	if (req.file) {
		uploadedFiles.push(req.file)
	}

	if (req.files) {
		if (Array.isArray(req.files)) {
			uploadedFiles.push(...req.files)
		} else {
			Object.values(req.files).forEach(fileArray => {
				if (Array.isArray(fileArray)) {
					uploadedFiles.push(...fileArray)
				}
			})
		}
	}

	if (uploadedFiles.length > 0) {
		for (const file of uploadedFiles) {
			mediaItems.push(
				await parseMediaFromSource(
					{
						buffer: file.buffer,
						mimetype: file.mimetype,
						filename: file.originalname,
						caption: globalCaption
					},
					defaultFilename,
					globalCaption
				)
			)
		}
	}

	// 2. Media array in JSON body (`req.body.media`)
	if (Array.isArray(body.media) && body.media.length > 0) {
		for (const item of body.media) {
			if (typeof item === 'string') {
				const isBase64 = item.startsWith('data:') || (!item.startsWith('http') && item.length > 200)
				mediaItems.push(
					await parseMediaFromSource(isBase64 ? { base64: item } : { path: item }, defaultFilename, globalCaption)
				)
			} else if (typeof item === 'object' && item !== null) {
				mediaItems.push(
					await parseMediaFromSource(
						{
							path: item.path,
							base64: item.base64,
							filename: item.filename,
							caption: item.caption ?? item.message ?? globalCaption
						},
						defaultFilename,
						globalCaption
					)
				)
			}
		}
	}

	// 3. Array of paths/urls or base64s (`req.body.paths` / `req.body.base64s`)
	const pathsArray = Array.isArray(body.paths) ? body.paths : Array.isArray(body.base64s) ? body.base64s : null
	if (pathsArray && pathsArray.length > 0) {
		for (const p of pathsArray) {
			if (typeof p === 'string' && p.trim()) {
				const isBase64 = p.startsWith('data:') || (!p.startsWith('http') && p.length > 200)
				mediaItems.push(
					await parseMediaFromSource(isBase64 ? { base64: p } : { path: p }, defaultFilename, globalCaption)
				)
			}
		}
	}

	// 4. Single path or base64 in JSON (`req.body.path` or `req.body.base64`)
	if (mediaItems.length === 0 && (body.path || body.base64)) {
		mediaItems.push(
			await parseMediaFromSource(
				{
					path: body.path,
					base64: body.base64,
					filename: defaultFilename,
					caption: globalCaption
				},
				defaultFilename,
				globalCaption
			)
		)
	}

	if (mediaItems.length === 0) {
		throw new Boom(
			'No media provided. Must provide file/files upload, or path, base64, paths, or media array in JSON body.',
			{ statusCode: 400 }
		)
	}

	return {
		numbers,
		mediaItems,
		delayMs: isNaN(delayMs) ? 1000 : delayMs,
		session
	}
}
