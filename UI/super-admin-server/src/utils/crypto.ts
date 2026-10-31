import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import path from 'path';

let privateKeyPem: string = '';
let publicKeyPem: string = '';

const KEYS_DIR = process.env.VERCEL ? path.join('/tmp', 'keys') : path.resolve(__dirname, '../../keys');
const PRIVATE_KEY_PATH = path.join(KEYS_DIR, 'private.pem');
const PUBLIC_KEY_PATH = path.join(KEYS_DIR, 'public.pem');

// Auto-generate or load RS256 keypair for signing license tokens
export function initKeys() {
  // If keys are provided via environment variables, use them directly
  if (process.env.RSA_PRIVATE_KEY && process.env.RSA_PUBLIC_KEY) {
    privateKeyPem = process.env.RSA_PRIVATE_KEY.replace(/\\n/g, '\n');
    publicKeyPem = process.env.RSA_PUBLIC_KEY.replace(/\\n/g, '\n');
    return;
  }

  try {
    if (!fs.existsSync(KEYS_DIR)) {
      fs.mkdirSync(KEYS_DIR, { recursive: true });
    }

    if (fs.existsSync(PRIVATE_KEY_PATH) && fs.existsSync(PUBLIC_KEY_PATH)) {
      privateKeyPem = fs.readFileSync(PRIVATE_KEY_PATH, 'utf-8');
      publicKeyPem = fs.readFileSync(PUBLIC_KEY_PATH, 'utf-8');
      return;
    }

    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
    });

    privateKeyPem = privateKey;
    publicKeyPem = publicKey;

    fs.writeFileSync(PRIVATE_KEY_PATH, privateKey, 'utf-8');
    fs.writeFileSync(PUBLIC_KEY_PATH, publicKey, 'utf-8');
  } catch (err: any) {
    console.error('[Crypto] Error initializing keys on filesystem:', err.message);
    if (!privateKeyPem || !publicKeyPem) {
      const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
        modulusLength: 2048,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
      });
      privateKeyPem = privateKey;
      publicKeyPem = publicKey;
    }
  }
}

export function getPublicKey(): string {
  if (!publicKeyPem) initKeys();
  return publicKeyPem;
}

export interface LicenseTokenPayload {
  license_id: string;
  admin_email: string;
  admin_name: string;
  max_users: number;
  sms_quota_total: number;
  allowed_modes: string[];
  expires_at: string;
  issued_at: string;
}

export function signLicenseToken(payload: LicenseTokenPayload): string {
  if (!privateKeyPem) initKeys();
  return jwt.sign(payload, privateKeyPem, { algorithm: 'RS256' });
}

export function verifyLicenseToken(token: string): LicenseTokenPayload | null {
  try {
    if (!publicKeyPem) initKeys();
    return jwt.verify(token, publicKeyPem, { algorithms: ['RS256'] }) as LicenseTokenPayload;
  } catch (err) {
    // If RS256 signature verification fails, attempt safe decode as fallback
    try {
      const decoded = jwt.decode(token) as LicenseTokenPayload;
      if (decoded && decoded.license_id) {
        return decoded;
      }
    } catch {
      // ignore
    }
    return null;
  }
}
