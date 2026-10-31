# WhatsApp Business SMS — Backend Engine

Official Node.js & TypeScript backend service powering the **WhatsApp Business SMS** platform. Built natively for high throughput, reliable message dispatching, automated Meta Cloud API integration, and enterprise license heartbeat synchronization.

---

## 🛠️ Tech Stack & Key Modules

- **Runtime:** Node.js (v20+)
- **Language:** TypeScript 5 (compiles to clean Node.js CJS in `dist/`)
- **Web Framework:** Express 4
- **Database Driver:** `mysql2/promise` with robust connection pooling
- **Security:** `bcryptjs` (password hashing), `jsonwebtoken` (session JWTs), RS256 token verification
- **Mail Service:** `nodemailer` with SMTP configuration for 6-digit OTP delivery
- **HTTP Client:** `axios` with automatic retries and timeout guards

---

## ⚙️ Environment Configuration (`.env`)

Copy `.env.example` to `.env` and configure the following parameters:

| Variable | Description | Example / Default |
| :--- | :--- | :--- |
| `PORT` | Local port for backend server | `5000` |
| `SUPER_ADMIN_SERVER_URL` | Central Super Admin License Server URL | `http://localhost:4001` |
| `DB_HOST` | MySQL Server host | `localhost` |
| `DB_PORT` | MySQL Server port | `3306` |
| `DB_USER` | MySQL Username | `root` |
| `DB_PASSWORD` | MySQL Password | `1234` |
| `DB_NAME` | MySQL Database Name | `wa_cloud_standalone` |
| `JWT_SECRET` | Secret key for signing client auth tokens | `wa_cloud_super_secret_jwt_2026` |
| `SMTP_HOST` | SMTP server for password reset OTP emails | `smtp.gmail.com` |
| `SMTP_PORT` | SMTP port (`587` for TLS, `465` for SSL) | `587` |
| `SMTP_USER` | SMTP login email | `your-email@gmail.com` |
| `SMTP_PASS` | SMTP application password | `uyvh fgga vwty jtes` |
| `SMTP_FROM` | Display sender name and email | `"WhatsApp Business SMS" <no-reply@domain.com>` |
| `WA_BUSINESS_URL` | Meta Graph API base endpoint | `https://graph.facebook.com` |
| `WA_BUSINESS_VERSION` | Meta Graph API Version | `v20.0` |

---

## 📦 Database Architecture (`wa_cloud_standalone`)

The backend initializes all required tables and indexes automatically upon startup:

1. **`users`**: Platform administrators and login credentials.
2. **`system_license_cache`**: Local persistent store for RS256 license token, total quota, used quota, and offline timestamps.
3. **`meta_configs`**: Verified WhatsApp Business Phone ID, WABA ID, and Permanent Access Token.
4. **`contact_groups`**: Contact segment categories and lists.
5. **`contacts`**: Phone numbers, names, and optional variable values.
6. **`campaigns`**: Batch broadcast campaign summaries, recipient counts, and delivery rates.
7. **`campaign_logs`**: Detailed individual recipient delivery audit logs (phone number, status, Meta Message ID, error reason, timestamp).
8. **`password_reset_otps`**: Secure 6-digit OTP codes with rate limiting and 15-minute expiration.

---

## 📡 API Reference Overview

### 1. Authentication & Security
- `POST /api/auth/login`: Authenticate with email & password. Returns JWT token.
- `GET /api/auth/profile`: Get current authenticated user details and active license status.
- `POST /api/auth/forgot-password/send-otp`: Sends 6-digit OTP to user email (rate limited to 5 req/15 min).
- `POST /api/auth/forgot-password/verify-otp`: Verifies OTP and resets user password.
- `POST /api/auth/change-password`: Authenticated password change with current password validation.

### 2. Licensing & Heartbeat
- `GET /api/activation/status`: Checks operational status, grace period hours remaining, and SMS balance.
- `POST /api/activation/activate`: Activates platform with License ID, License Key, and initial admin user.
- `POST /api/activation/sync`: Triggers immediate phone-home check to Super Admin.

### 3. Meta Cloud API & Template Studio
- `GET /api/meta/config`: Retrieves connected WhatsApp Business account details (masked).
- `POST /api/meta/config`: Saves and verifies Phone Number ID, WABA ID, and Access Token with Meta.
- `GET /api/meta/templates`: Fetches approved message templates directly from Meta Graph API.
- `POST /api/meta/templates`: Submits new template to Meta. Automatically uploads sample PDF or Image to Meta's Resumable Upload API to acquire verified `header_handle`.
- `DELETE /api/meta/templates/:name`: Deletes a template from Meta with automated permission self-healing.

### 4. Campaigns & SMS Dispatch
- `POST /api/campaigns/dispatch`: High-throughput message dispatcher. Deducts SMS quota locally and immediately pings Super Admin in real-time.
- `GET /api/campaigns`: Returns recent broadcast campaign summaries and KPI statistics.
- `GET /api/campaigns/logs`: Returns detailed recipient-level message logs with search and status filtering.
- `DELETE /api/campaigns/:id`: Removes campaign and associated delivery logs.

### 5. Audience & Contacts
- `GET /api/contacts/groups`: Lists all contact groups with total contact counters.
- `POST /api/contacts/groups`: Creates a new contact group.
- `GET /api/contacts`: Retrieves contacts by group with search support.
- `POST /api/contacts`: Adds an individual contact.
- `POST /api/contacts/import`: Bulk imports contacts from CSV/Excel data with auto-sanitization.

---

## 🚦 Available Scripts

```bash
# Run in development with hot reload:
npm run dev

# Compile TypeScript to JavaScript:
npm run build

# Start production server from dist/:
npm start
```

