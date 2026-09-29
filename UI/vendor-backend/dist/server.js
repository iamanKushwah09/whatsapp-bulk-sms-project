"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const dotenv_1 = __importDefault(require("dotenv"));
const init_1 = require("./db/init");
const phoneHome_service_1 = require("./services/phoneHome.service");
const api_routes_1 = __importDefault(require("./routes/api.routes"));
dotenv_1.default.config();
const app = (0, express_1.default)();
const PORT = process.env.PORT || 5000;
app.use((0, cors_1.default)());
app.use(express_1.default.json({ limit: '100mb' }));
app.use(express_1.default.urlencoded({ extended: true, limit: '100mb' }));
// Normalize double slashes in paths (e.g. //admin/activate -> /admin/activate)
app.use((req, res, next) => {
    if (req.url.includes('//')) {
        req.url = req.url.replace(/\/{2,}/g, '/');
    }
    next();
});
// Mount API routes
app.use(api_routes_1.default);
app.get('/health', (req, res) => {
    res.json({ status: 'ok', server: 'vendor-backend', time: new Date().toISOString() });
});
async function startVendorServer() {
    await (0, init_1.initVendorDb)();
    // Initial phone-home ping if license key configured
    if (process.env.LICENSE_ID && process.env.LICENSE_KEY) {
        console.log('[VendorServer] Performing initial phone-home verification...');
        await (0, phoneHome_service_1.performPhoneHomeCheck)();
    }
    else {
        console.log('[VendorServer] Unactivated state. Run POST /admin/activate to bootstrap.');
    }
    // Periodic phone-home sync every 60 seconds
    setInterval(() => {
        (0, phoneHome_service_1.performPhoneHomeCheck)().catch(err => {
            console.warn('[PhoneHome] Interval check error:', err.message);
        });
    }, 60000);
    const portNum = Number(PORT);
    app.listen(portNum, '0.0.0.0', () => {
        console.log(`====================================================`);
        console.log(`  Vendor Backend Server running on port ${portNum}      `);
        console.log(`  Activation Endpoint: http://0.0.0.0:${portNum}/admin/activate`);
        console.log(`====================================================`);
    });
}
startVendorServer().catch(err => {
    console.error('Fatal error starting vendor-backend:', err);
});
