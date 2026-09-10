# 🚀 WhatsApp Bulk SMS & Multi-Tenant Reseller Platform

Welcome to the Master Guide for the enterprise-grade WhatsApp Bulk Messaging Platform. This platform features a **3-tier Role-Based Access Control (RBAC)** licensing system, allowing resellers to activate their whitelabel control centers and provision end-user messaging accounts powered by multiple high-performance WhatsApp engines.

---

## 📌 Architecture & Component Ports

The platform is split into two secure frontend realms: **Private License Network** (for you, the platform owner) and **Public Client System** (for resellers and their end users). All databases share a centralized MySQL layer.

```
       [PRIVATE LICENSE NETWORK]                         [PUBLIC VENDOR SYSTEM]
 ┌────────────────────────────────┐                 ┌────────────────────────────────┐
 │  Super Admin Frontend (3001)   │                 │    Client UI Frontend (3000)   │
 └──────────────┬─────────────────┘                 └──────────────┬─────────────────┘
                │                                                  │
                ▼                                                  ▼
 ┌────────────────────────────────┐                 ┌────────────────────────────────┐
 │   Super Admin Server (4001)    │                 │     Vendor Backend (5001)      │
 └────────────────────────────────┘                 └──────────────┬─────────────────┘
                                                                   │
                                                       ┌───────────┴───────────┐
                                                       ▼                       ▼
                                             ┌──────────────────┐    ┌──────────────────┐
                                             │ WPPConnect (Mode1)│    │  Baileys Engine  │
                                             │  Server (21465)   │    │  (Mode2) (3002)  │
                                             └─────────┬────────┘    └─────────┬────────┘
                                                       │                       │
                                                       └───────────┬───────────┘
                                                                   ▼
                                                       ┌───────────────────────┐
                                                       │ Shared MySQL DB (3306)│
                                                       └───────────────────────┘
```

### 📂 Directory & Port Assignments

| Component | Port | Folder Location | Theme | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **Client UI Frontend** | `3000` | [`UI/frontend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/frontend) | Light | Whitelabel portal for Reseller Admins and End Users (Unified Login). |
| **Super Admin UI** | `3001` | [`UI/super-admin-frontend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/super-admin-frontend) | Light | Private interface for the platform owner to issue and manage licenses. |
| **Baileys Engine** | `3002` | [`Baileys`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/Baileys) | N/A | REST API layer built over Baileys socket. |
| **Super Admin Server**| `4001` | [`UI/super-admin-server`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/super-admin-server) | N/A | Signs RS256 JWT tokens for vendor activation. |
| **Vendor Backend** | `5001` | [`UI/vendor-backend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/vendor-backend) | N/A | Gateway that enforces user quotas, validates licenses, and logs messages. |
| **WPPConnect Server** | `21465`| [`wppconnect-server`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/wppconnect-server) | N/A | Multi-session WhatsApp engine. |

---

## 🔑 Unified Login Page (Vite Frontend - Port 3000)

We have removed role switches and tabs from the client portal login flow. Both reseller admins and end users share a single, beautiful login page:
* The frontend tries to log the credentials in as a **Reseller Admin** (`/admin/login`). If verified, they are directly taken to the **Reseller Control Center**.
* If admin check fails, it automatically tries to verify them as an **End User** (`/user/login`). If verified, they are logged in to the **User Messaging Station**.
* If both checks fail, a standard invalid credentials notification is shown.
* The header displays the logged-in role dynamically along with a secure, centralized **Sign Out** button.

---

## 🛢️ Shared MySQL Database Configuration

Both **Baileys (3002)** and **WPPConnect-Server (21465)** write to a shared database schema in MySQL (e.g. `baileys_db` or custom).
* `wa_auth_keys`: Automatically stores credentials, secrets, and auth state keys.
* `wa_sessions`: Tracks dynamic status (connected, disconnected, qr_pending) along with active numbers, usernames, and base64 QR codes.
* `wa_messages`: Logs every single incoming and outgoing dispatch status (sent, failed, sending).

---

## 🚀 How to Run the Platform (Step-by-Step)

Ensure you have a local MySQL instance running (default port `3306`) with a database created (e.g., named `baileys`).

### Step 1: Run the Baileys Engine (Port 3002)
1. Open a terminal in [`Baileys`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/Baileys):
   ```bash
   npm install
   ```
2. Configure database variables in your `.env` file:
   ```env
   PORT=3002
   MYSQL_HOST=localhost
   MYSQL_PORT=3306
   MYSQL_USER=root
   MYSQL_PASSWORD=1234
   MYSQL_DATABASE=baileys
   ```
3. Start the engine:
   ```bash
   npm run start
   ```

### Step 2: Run the WPPConnect Server (Port 21465)
1. Open a terminal in [`wppconnect-server`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/wppconnect-server):
   ```bash
   npm install
   ```
2. Set your environment variables in `.env` (maps to the same database):
   ```env
   PORT=21465
   HOST=http://localhost
   SECRET_KEY=THISISMYSECURETOKEN
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=1234
   DB_NAME=baileys
   ```
3. Start the engine:
   ```bash
   npm run dev
   ```

### Step 3: Run the Super Admin Server (Port 4001)
1. Open a terminal in [`UI/super-admin-server`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/super-admin-server):
   ```bash
   npm install
   ```
2. Copy and configure variables in `.env`:
   ```bash
   copy .env.example .env
   ```
3. Start the license server:
   ```bash
   npm run dev
   ```

### Step 4: Run the Vendor Backend Wrapper (Port 5001)
1. Open a terminal in [`UI/vendor-backend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/vendor-backend):
   ```bash
   npm install
   ```
2. Configure `.env` to locate your engines and the Super Admin verification route:
   ```env
   PORT=5001
   MYSQL_HOST=localhost
   MYSQL_PORT=3306
   MYSQL_USER=root
   MYSQL_PASSWORD=1234
   MYSQL_DATABASE=baileys
   SUPER_ADMIN_URL=http://localhost:4001
   BAILEYS_URL=http://localhost:3002
   WPPCONNECT_URL=http://localhost:21465
   ```
3. Start the backend:
   ```bash
   npm run dev
   ```

### Step 5: Start client UI Frontend (Port 3000)
1. Open a terminal in [`UI/frontend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/frontend):
   ```bash
   npm install
   ```
2. Start the Vite React client:
   ```bash
   npm run dev
   ```
3. Access the whitelabel vendor portal on `http://localhost:3000`.

### Step 6: Start Private Super Admin UI (Port 3001)
1. Open a terminal in [`UI/super-admin-frontend`](file:///D:/Whatsapp%20Bulk%20Sms%20Project/UI/super-admin-frontend):
   ```bash
   npm install
   ```
2. Start the Vite Super Admin React portal:
   ```bash
   npm run dev
   ```
3. Access your private license console on `http://localhost:3001`.

---

## ⚡ 1-Click Production Deployment (Optimized Monorepo)

### Method A: Native PM2 Orchestration (Linux VPS / Windows)
Instead of opening 6 separate terminal windows, run the whole platform with automated process management, crash recovery, and unified logging:

1. **Install all dependencies in one shot:**
   ```bash
   npm run install:all
   ```
2. **Build all services for production:**
   ```bash
   npm run build:all
   ```
3. **Start all 6 services in background with PM2:**
   ```bash
   npm run start:pm2
   ```
4. **Monitor and Manage:**
   ```bash
   npm run status      # View status and memory of all 6 services
   npm run logs        # Stream real-time logs from all services
   npm run restart:pm2 # Gracefully restart all services
   npm run stop:pm2    # Stop all services
   ```

### Method B: Docker & Docker Compose Containerization
Deploy with pre-configured MySQL 8, Nginx reverse proxy, and isolated engines:
```bash
docker-compose up -d --build
```

### Method C: One-Click Shell Scripts
* **Linux VPS / Ubuntu Server:** Run `./deploy.sh`
* **Windows Server:** Run `deploy.bat`

---

## 🧭 Walkthrough & Production Flow

### 1. Issue / Edit Reseller License Key
* Open `http://localhost:3001` (Super Admin UI).
* Fill out the **Issue / Renew Vendor License** form or click **Edit** on an existing reseller row.
* Define max user capacity (e.g. `10`), total SMS quota (e.g. `50000`), validity, and allowed engine modes.
* Dedicated reservation automatically locks quota to the reseller without duplicates.

### 2. Activate the Vendor/Reseller Backend
* Open `http://localhost:3000` (Client Unified UI).
* Click **Update License Key** or activate during first-run setup.
* Reseller Admin gets instant access to the **Reseller Control Center**.

### 3. Provision End Users & Wallet Allocation (Option 1 Model)
* In Reseller Admin Console, provision client accounts and allocate their dedicated SMS quota.
* Clients sign in at `http://localhost:3000`, connect their WhatsApp session (Mode 1 or Mode 2), and dispatch text, photos, videos, and documents reliably.
