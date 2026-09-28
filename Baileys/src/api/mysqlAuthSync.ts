import { existsSync } from 'fs'
import { mkdir, readdir, readFile, unlink, writeFile } from 'fs/promises'
import mysql from 'mysql2/promise'
import path from 'path'

let pool: mysql.Pool | null = null
let isConnected = false

export function isMySQLConfigured(): boolean {
	return Boolean(
		process.env.MYSQL_URL ||
			process.env.DATABASE_URL ||
			(process.env.MYSQL_HOST && process.env.MYSQL_USER) ||
			(process.env.DB_HOST && process.env.DB_USER)
	)
}

export async function getMySQLPool(): Promise<mysql.Pool | null> {
	if (pool) return pool
	if (!isMySQLConfigured()) return null

	try {
		const connectionUri = process.env.MYSQL_URL || process.env.DATABASE_URL

		if (connectionUri) {
			pool = mysql.createPool({
				uri: connectionUri,
				waitForConnections: true,
				connectionLimit: 5,
				queueLimit: 0,
				ssl: process.env.MYSQL_SSL === 'false' ? undefined : { rejectUnauthorized: false }
			})
		} else {
			pool = mysql.createPool({
				host: process.env.MYSQL_HOST || process.env.DB_HOST || 'localhost',
				port: Number(process.env.MYSQL_PORT || process.env.DB_PORT || 3306),
				user: process.env.MYSQL_USER || process.env.DB_USER || 'root',
				password: process.env.MYSQL_PASSWORD || process.env.DB_PASSWORD || '',
				database: process.env.MYSQL_DATABASE || process.env.DB_NAME || 'defaultdb',
				waitForConnections: true,
				connectionLimit: 5,
				queueLimit: 0,
				ssl: process.env.MYSQL_SSL === 'true' || process.env.AIVEN_SSL === 'true'
					? { rejectUnauthorized: false }
					: undefined
			})
		}

		// Verify connection and create table
		const conn = await pool.getConnection()
		await conn.query(`
			CREATE TABLE IF NOT EXISTS baileys_auth_state (
				id VARCHAR(255) PRIMARY KEY,
				data LONGTEXT NOT NULL,
				updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
			) ENGINE=InnoDB;
		`)
		conn.release()

		isConnected = true
		console.log('✅ [MySQL Auth] Connected to MySQL database successfully for session persistence.')
		return pool
	} catch (err: any) {
		console.warn('⚠️ [MySQL Auth] Could not connect to MySQL:', err.message)
		pool = null
		isConnected = false
		return null
	}
}

/**
 * Restores all saved session keys from MySQL into the local auth folder on startup.
 */
export async function restoreSessionFromMySQL(folder: string): Promise<number> {
	try {
		const db = await getMySQLPool()
		if (!db) return 0

		if (!existsSync(folder)) {
			await mkdir(folder, { recursive: true })
		}

		const [rows] = await db.query('SELECT id, data FROM baileys_auth_state')
		const records = rows as Array<{ id: string; data: string }>

		let restoredCount = 0
		for (const record of records) {
			const filename = record.id.endsWith('.json') ? record.id : `${record.id}.json`
			const dest = path.join(folder, filename)
			await writeFile(dest, record.data, 'utf-8')
			restoredCount++
		}

		if (restoredCount > 0) {
			console.log(`📦 [MySQL Auth] Restored ${restoredCount} session files from MySQL.`)
		}
		return restoredCount
	} catch (err: any) {
		console.warn('⚠️ [MySQL Auth] Failed to restore session from MySQL:', err.message)
		return 0
	}
}

/**
 * Upserts a key/file into MySQL.
 */
export async function saveKeyToMySQL(filename: string, data: string): Promise<void> {
	try {
		const db = await getMySQLPool()
		if (!db) return

		const keyId = filename.replace(/\.json$/, '')
		await db.query(
			`INSERT INTO baileys_auth_state (id, data) VALUES (?, ?)
			 ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = CURRENT_TIMESTAMP`,
			[keyId, data]
		)
	} catch (err: any) {
		console.warn(`⚠️ [MySQL Auth] Failed to save key ${filename}:`, err.message)
	}
}

/**
 * Removes a key from MySQL.
 */
export async function removeKeyFromMySQL(filename: string): Promise<void> {
	try {
		const db = await getMySQLPool()
		if (!db) return

		const keyId = filename.replace(/\.json$/, '')
		await db.query('DELETE FROM baileys_auth_state WHERE id = ?', [keyId])
	} catch (err: any) {
		console.warn(`⚠️ [MySQL Auth] Failed to remove key ${filename}:`, err.message)
	}
}

/**
 * Syncs all JSON files in the local auth folder to MySQL.
 */
export async function syncAuthFolderToMySQL(folder: string): Promise<void> {
	try {
		const db = await getMySQLPool()
		if (!db || !existsSync(folder)) return

		const files = await readdir(folder)
		for (const file of files) {
			if (file.endsWith('.json')) {
				const filePath = path.join(folder, file)
				const content = await readFile(filePath, 'utf-8')
				await saveKeyToMySQL(file, content)
			}
		}
	} catch (err: any) {
		console.warn('⚠️ [MySQL Auth] Failed to sync folder to MySQL:', err.message)
	}
}

/**
 * Clears all auth keys in MySQL (upon logout).
 */
export async function clearMySQLAuth(): Promise<void> {
	try {
		const db = await getMySQLPool()
		if (!db) return

		await db.query('DELETE FROM baileys_auth_state')
		console.log('🗑️ [MySQL Auth] Cleared baileys_auth_state table.')
	} catch (err: any) {
		console.warn('⚠️ [MySQL Auth] Failed to clear MySQL auth table:', err.message)
	}
}
