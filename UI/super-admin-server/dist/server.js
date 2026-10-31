"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.app = void 0;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const init_1 = require("./db/init");
const crypto_1 = require("./utils/crypto");
const api_routes_1 = __importDefault(require("./routes/api.routes"));
dotenv_1.default.config();
const app = (0, express_1.default)();
exports.app = app;
const PORT = process.env.PORT || 4000;
app.use((0, cors_1.default)());
app.use(express_1.default.json());
// Normalize double slashes in paths
app.use((req, res, next) => {
    if (req.url.includes('//')) {
        req.url = req.url.replace(/\/{2,}/g, '/');
    }
    next();
});
// Mount API routes
app.use(api_routes_1.default);
app.get('/health', (req, res) => {
    res.json({ status: 'ok', server: 'super-admin-server', time: new Date().toISOString() });
});
async function startServer() {
    // Initialize RSA Keys for licensing
    (0, crypto_1.initKeys)();
    // Initialize DB tables
    await (0, init_1.initDb)();
    const portNum = Number(PORT);
    app.listen(portNum, '0.0.0.0', () => {
        console.log(`====================================================`);
        console.log(`  Super Admin License Server running on port ${portNum} `);
        console.log(`  Phone-Home Endpoint: http://0.0.0.0:${portNum}/api/verify-license`);
        console.log(`====================================================`);
    });
}
startServer().catch(err => {
    console.error('Fatal error starting super-admin-server:', err);
});
exports.default = app;
