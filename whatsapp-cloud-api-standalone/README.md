# WhatsApp Business SMS — Official Cloud API Platform

[![Meta Official Cloud API](https://img.shields.io/badge/Meta%20Cloud%20API-v20.0-10b981.svg)](https://developers.facebook.com/docs/whatsapp)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933.svg)](https://nodejs.org/)
[![React 18](https://img.shields.io/badge/React-18-61dafb.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)
[![License System](https://img.shields.io/badge/RS256%20License-Enterprise%20Protected-8b5cf6.svg)](#license--heartbeat-architecture)

**WhatsApp Business SMS** is an enterprise-grade standalone bulk messaging and marketing automation platform built natively on the **Official Meta WhatsApp Cloud API (Graph API v20.0)**. 

Engineered for production environments, this platform operates autonomously on Windows Servers / Linux VPS while maintaining periodic licensing heartbeats and credit synchronization with the central Super Admin License Server.

---

## 🌟 Key Platform Capabilities

1. **Meta Cloud API Direct Integration:**
   - Official Meta WhatsApp Cloud API v20.0 with 100% green-badge compliance.
   - Zero risk of phone number blocking by third-party scrapers or emulators.
   - Ultra-fast message delivery speeds (up to 80 messages/second).

2. **Official Meta Template Studio & Presets:**
   - **One-Click Predefined Industry Templates:** Pre-configured templates for Order Confirmation with PDF Invoice, Delivery Alerts, Payment Receipts, Marketing Flash Sales, Booking Reminders, and OTP Verification.
   - **Real Media Sample Upload:** Upload actual PDF invoices (`.pdf`) or promotional banners (`.jpg`/`.png`) during template creation. Automated pipeline uploads sample assets to Meta's Resumable Upload API (`POST /v20.0/{app_id}/uploads`) to secure verified `header_handle` tokens required for approval.
   - **Interactive Live WhatsApp Chat Simulator:** Realistic real-time chat bubble preview displaying dynamic variable substitution, document attachment cards, and interactive CTA / Quick Reply buttons.
   - **One-Click Template Lifecycle Management:** Create, track approval status (APPROVED, PENDING, REJECTED), and delete templates with automatic permission self-healing.

3. **High-Throughput Campaign Studio:**
   - Broadcast to large contact groups or ad-hoc recipient lists.
   - Variable personalization (e.g. `{{name}}`, `{{order_id}}`, `{{amount}}`).
   - Configurable dispatch rate limiting and delay throttling to maintain phone quality rating.

4. **Detailed SMS Send History & Delivery Auditing:**
   - Real-time recipient-level delivery logs with individual status badges (`SENT`, `DELIVERED`, `READ`, `FAILED`).
   - Precise error reason tracking (Meta API error codes, invalid phone numbers, unapproved templates).
   - Official Meta Message IDs for every dispatched SMS.
   - Live search by recipient number, status filtering, and **1-Click CSV Export** for client reports.

5. **Contacts & Audience Management:**
   - Unlimited custom contact groups.
   - One-click bulk CSV/Excel import with automatic international phone number normalization (+91, +1, etc.).
   - Full CRUD operations with instant search and pagination.

6. **Enterprise License & Heartbeat Protection:**
   - Cryptographically signed RS256 JWT license tokens issued by Super Admin.
   - **1-Hour Heartbeat Synchronization:** Automatically syncs credit consumption and verifies license validity every 60 minutes.
   - **Instant SMS Quota Deduction:** Each sent SMS immediately decrements local balance and pings Super Admin in the background.
   - **5-Day Offline Grace Protection:** If central Super Admin network is unreachable or undergoes maintenance, the standalone platform continues sending messages uninterrupted for up to 120 hours (5 days) before locking.
   - **Three-Tier Secure Password Reset:**
     - 6-Digit Email OTP verification on login screen.
     - Direct reset by Super Admin from Central Console.
     - Authenticated Change Password modal inside user dashboard.

---

## 📁 Repository & Folder Architecture

```
whatsapp-cloud-api-standalone/
│
├── backend/                        # Node.js + Express + TypeScript Backend
│   ├── src/
│   │   ├── controllers/            # Route controllers (Auth, Campaigns, Meta, Contacts)
│   │   ├── db/                     # MySQL connection pool & automated schema migrations
│   │   ├── middleware/             # JWT auth & operational license checks
│   │   ├── routes/                 # Express API routes
│   │   ├── services/               # Meta Cloud API, Campaign Queue, OTP & PhoneHome
│   │   └── server.ts               # Application entrypoint
│   ├── .env                        # Active environment variables
│   ├── .env.example                # Documented configuration template
│   ├── package.json
│   ├── tsconfig.json
│   └── README.md                   # Dedicated backend documentation
│
├── frontend/                       # React 18 + Vite + TypeScript Frontend
│   ├── src/
│   │   ├── components/             # Navbar, TemplateStudio, CampaignStudio, History, etc.
│   │   ├── services/               # Axios API client with bearer token injection
│   │   ├── App.tsx                 # Master view router & license status monitor
│   │   ├── main.tsx                # React DOM root
│   │   └── index.css               # Clean modern typography, responsive layout & styles
│   ├── .env                        # Frontend environment variables
│   ├── .env.example                # Documented template
│   ├── package.json
│   ├── vite.config.ts
│   └── README.md                   # Dedicated frontend documentation
│
└── README.md                       # Master platform guide (this file)
```

---

## ⚡ Quick Start Guide (Local / Development)

### Prerequisites:
- **Node.js**: v18.0.0 or higher
- **MySQL**: v8.0 or higher
- **Super Admin Server**: Running on `http://localhost:4001` (or your central domain)

### 1. Database Setup:
Create the standalone database in MySQL:
```sql
CREATE DATABASE IF NOT EXISTS wa_cloud_standalone CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

### 2. Backend Installation & Startup:
```bash
cd backend
npm install

# Start in Hot-Reload Development Mode:
npm run dev

# Or build and run for production:
npm run build
npm start
```
The backend starts at `http://localhost:5000`. Database tables and indexes are generated automatically on first boot.

### 3. Frontend Installation & Startup:
```bash
cd frontend
npm install

# Start Vite Dev Server:
npm run dev
```
Open `http://localhost:3000` in your web browser.

---

## 🚀 Production Deployment (Windows Server / Linux VPS)

### Option A: Running with PM2 (Recommended)

1. **Build Backend & Frontend:**
   ```bash
   cd backend && npm run build
   cd ../frontend && npm run build
   ```

2. **Start Backend with PM2:**
   ```bash
   npm install -g pm2
   cd backend
   pm2 start dist/server.js --name "whatsapp-cloud-backend"
   pm2 save
   pm2 startup
   ```

3. **Serve Frontend:**
   - **Using Nginx (Linux VPS):** Point Nginx `root` to `whatsapp-cloud-api-standalone/frontend/dist` and proxy `/api/` requests to `http://127.0.0.1:5000/api/`.
   - **Using IIS (Windows Server):** Point IIS Web Site to `frontend/dist` with URL Rewrite configured for SPA routing and reverse proxy for `/api`.
   - **Using Node `serve`:**
     ```bash
     npm install -g serve
     pm2 start "serve -s frontend/dist -l 3000" --name "whatsapp-cloud-frontend"
     ```

---

## 🔒 Security & Best Practices

1. **Keep `.env` Secrets Protected:** Never commit sensitive access tokens or database passwords to public version control.
2. **Access Token Lifespan:** Use Meta Permanent System User Access Tokens generated from Meta Business Manager with `whatsapp_business_management` and `whatsapp_business_messaging` permissions.
3. **Database Backups:** Schedule regular MySQL dumps of `wa_cloud_standalone` for historical message logs and audience records.

---

## 👥 Support & License

Designed and maintained for enterprise clients and resellers. For license keys or quota allocations, contact your administrator via the **Super Admin Console**.
