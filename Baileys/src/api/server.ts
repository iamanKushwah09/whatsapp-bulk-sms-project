import express from 'express'
import { existsSync, readFileSync } from 'fs'
import path from 'path'
import swaggerUi from 'swagger-ui-express'
import { apiRouter } from './routes.js'
import { waService } from './waService.js'

if (existsSync('.env')) {
	try {
		process.loadEnvFile('.env')
	} catch {
		// Ignore if .env loading fails
	}
}

const app = express()
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3002

// Built-in CORS middleware allowing all origins and standard API headers
app.use((_req, res, next) => {
	res.setHeader('Access-Control-Allow-Origin', '*')
	res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, PATCH, OPTIONS')
	res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, Origin, Api-Key, x-api-key')
	if (_req.method === 'OPTIONS') {
		return res.sendStatus(200)
	}

	next()
})

// Normalize double slashes in paths
app.use((req, _res, next) => {
	if (req.url.includes('//')) {
		req.url = req.url.replace(/\/{2,}/g, '/')
	}
	next()
})

app.use(express.json({ limit: '100mb' }))
app.use(express.urlencoded({ extended: true, limit: '100mb' }))

// Serve Swagger UI Documentation
try {
	const swaggerSpecPath = path.resolve('docs/swagger.json')
	if (existsSync(swaggerSpecPath)) {
		const swaggerDocument = JSON.parse(readFileSync(swaggerSpecPath, 'utf8'))
		app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument))
	}
} catch (err) {
	console.warn('Failed to load Swagger documentation UI:', err)
}

// Health check endpoint for Render / Uptime monitors
app.get('/health', (_req, res) => {
	res.status(200).json({
		status: 'ok',
		service: 'baileys-whatsapp-api',
		uptime: process.uptime(),
		timestamp: new Date().toISOString()
	})
})

// Mount API routes
app.use('/api', apiRouter)

// Root endpoint for sanity check
app.get('/', (_req, res) => {
	res.json({
		service: 'WPPConnect / Baileys WhatsApp REST API',
		status: 'running',
		documentation: '/api-docs',
		health: '/health',
		endpoints: {
			getQr: '/api/qr',
			getStatus: '/api/status',
			sessionStatus: '/api/:session/check-connection-session',
			sendPhoto: '/api/send-photo (POST)',
			sendImage: '/api/send-image (POST)',
			sendVideo: '/api/send-video (POST)',
			sendFile: '/api/send-file (POST)',
			sendDocument: '/api/send-document (POST)',
			sendMessage: '/api/send-message (POST)',
			sendBulk: '/api/send-bulk (POST)',
			logout: '/api/logout (POST)'
		}
	})
})

async function startServer() {
	try {
		app.listen(PORT, '0.0.0.0', () => {
			console.log(`=================================`)
			console.log(`WhatsApp API Server is running!`)
			console.log(`PORT: ${PORT}`)
			console.log(`Host: 0.0.0.0 (Cloud Ready)`)
			console.log(`Health Check: http://0.0.0.0:${PORT}/health`)
			console.log(`Swagger Docs: http://0.0.0.0:${PORT}/api-docs`)
			console.log(`=================================`)
		})

		console.log('Initializing WhatsApp Service...')
		await waService.init()
		console.log('Auto-restoring all active user sessions from disk...')
		await waService.autoRestoreSessions()
	} catch (err) {
		console.error('Failed to start WhatsApp API Server:', err)
		process.exit(1)
	}
}

void startServer()
