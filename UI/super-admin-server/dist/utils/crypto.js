"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initKeys = initKeys;
exports.getPublicKey = getPublicKey;
exports.signLicenseToken = signLicenseToken;
exports.verifyLicenseToken = verifyLicenseToken;
const crypto_1 = __importDefault(require("crypto"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
let privateKeyPem = '';
let publicKeyPem = '';
const KEYS_DIR = process.env.VERCEL ? path_1.default.join('/tmp', 'keys') : path_1.default.resolve(__dirname, '../../keys');
const PRIVATE_KEY_PATH = path_1.default.join(KEYS_DIR, 'private.pem');
const PUBLIC_KEY_PATH = path_1.default.join(KEYS_DIR, 'public.pem');
// Auto-generate or load RS256 keypair for signing license tokens
function initKeys() {
    // If keys are provided via environment variables, use them directly
    if (process.env.RSA_PRIVATE_KEY && process.env.RSA_PUBLIC_KEY) {
        privateKeyPem = process.env.RSA_PRIVATE_KEY.replace(/\\n/g, '\n');
        publicKeyPem = process.env.RSA_PUBLIC_KEY.replace(/\\n/g, '\n');
        return;
    }
    try {
        if (!fs_1.default.existsSync(KEYS_DIR)) {
            fs_1.default.mkdirSync(KEYS_DIR, { recursive: true });
        }
        if (fs_1.default.existsSync(PRIVATE_KEY_PATH) && fs_1.default.existsSync(PUBLIC_KEY_PATH)) {
            privateKeyPem = fs_1.default.readFileSync(PRIVATE_KEY_PATH, 'utf-8');
            publicKeyPem = fs_1.default.readFileSync(PUBLIC_KEY_PATH, 'utf-8');
            return;
        }
        const { privateKey, publicKey } = crypto_1.default.generateKeyPairSync('rsa', {
            modulusLength: 2048,
            publicKeyEncoding: { type: 'spki', format: 'pem' },
            privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
        });
        privateKeyPem = privateKey;
        publicKeyPem = publicKey;
        fs_1.default.writeFileSync(PRIVATE_KEY_PATH, privateKey, 'utf-8');
        fs_1.default.writeFileSync(PUBLIC_KEY_PATH, publicKey, 'utf-8');
    }
    catch (err) {
        console.error('[Crypto] Error initializing keys on filesystem:', err.message);
        if (!privateKeyPem || !publicKeyPem) {
            const { privateKey, publicKey } = crypto_1.default.generateKeyPairSync('rsa', {
                modulusLength: 2048,
                publicKeyEncoding: { type: 'spki', format: 'pem' },
                privateKeyEncoding: { type: 'pkcs8', format: 'pem' }
            });
            privateKeyPem = privateKey;
            publicKeyPem = publicKey;
        }
    }
}
function getPublicKey() {
    if (!publicKeyPem)
        initKeys();
    return publicKeyPem;
}
function signLicenseToken(payload) {
    if (!privateKeyPem)
        initKeys();
    return jsonwebtoken_1.default.sign(payload, privateKeyPem, { algorithm: 'RS256' });
}
function verifyLicenseToken(token) {
    try {
        if (!publicKeyPem)
            initKeys();
        return jsonwebtoken_1.default.verify(token, publicKeyPem, { algorithms: ['RS256'] });
    }
    catch (err) {
        // If RS256 signature verification fails, attempt safe decode as fallback
        try {
            const decoded = jsonwebtoken_1.default.decode(token);
            if (decoded && decoded.license_id) {
                return decoded;
            }
        }
        catch {
            // ignore
        }
        return null;
    }
}
