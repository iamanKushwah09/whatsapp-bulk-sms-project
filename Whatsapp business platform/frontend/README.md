# WhatsApp Business SMS — Frontend Client

Official Single Page Application (SPA) client for the **WhatsApp Business SMS** platform. Built with React 18, Vite, and TypeScript, engineered for maximum responsiveness, clean modern aesthetics, and official Meta Cloud API integration.

---

## 🎨 Tech Stack & UI Highlights

- **Framework:** React 18 (Hooks, Functional Architecture)
- **Build Tool:** Vite 5 (Sub-second HMR & optimized production bundling)
- **Language:** TypeScript 5
- **Icons:** `lucide-react`
- **HTTP Client:** `axios` with global auth header injection and resilient session interceptors
- **Responsive Design:** Pure CSS with CSS custom variables, adaptive grid, mobile drawer layouts, and official WhatsApp color grading.

---

## 🖥️ Platform Modules & UI Views

1. **Top Enterprise Navbar:**
   - Official branding (`WhatsApp Business SMS PRO`).
   - Real-time license status badge (`LICENSE ACTIVE` / `OFFLINE GRACE`).
   - Dynamic SMS quota pill showing used, remaining, and total balance.
   - 1-Click `Sync` button to manually verify license with central server.
   - User profile dropdown with authenticated **Change Password** modal.

2. **Template Campaign Studio:**
   - Intuitive campaign creator for Meta approved templates.
   - Dynamic variable mapping (e.g. `{{1}}`, `{{2}}`).
   - Contact group selector or ad-hoc custom recipient numbers.
   - Real-time campaign summary report upon completion.

3. **Official Meta Templates Studio:**
   - **Predefined Industry Library:** 1-Click presets for Order Confirmation, Shipping Updates, Payment Receipts, Flash Sales, and OTPs.
   - **Real Media Sample Upload:** Drag-and-drop dropzones for sample PDF invoices (`.pdf`) and promotional banner images (`.jpg`/`.png`).
   - **Realistic WhatsApp Chat Simulator:** Right-side phone container showing live document attachment cards, banner images, interpolated variable values, and interactive CTA buttons.
   - Real-time approval status monitoring (`APPROVED`, `PENDING REVIEW`, `REJECTED`).
   - Delete action with live `Deleting...` spinner and permission self-healing.

4. **Contacts & Groups Manager:**
   - Create custom audience segments and contact groups.
   - 1-Click bulk CSV/Excel import with automatic duplicate removal and phone formatting (+91 prefixing).
   - Instant search and contact management.

5. **SMS Send History & Auditing:**
   - 4 Top KPI statistic cards: Total Campaigns, Successfully Sent, Failed, and Delivery Rate %.
   - **Campaigns Summary View:** High-level batch performance overview with progress bars.
   - **Recipient Delivery Logs View:** Recipient-by-recipient audit table displaying Phone Number, Campaign/Template name, Status badge, Meta Message ID, Exact Failure Error Reason, and Timestamp.
   - Live search by recipient phone number.
   - Status filters (`All`, `Sent`, `Failed`).
   - **Export CSV:** Downloads complete delivery records as a spreadsheet.

6. **Authentication & Password Recovery:**
   - Clean enterprise Sign-In page.
   - **Forgot Password (2-Step Email OTP):** Enter registered email, receive 6-digit OTP via SMTP, verify, and set new password without old password.
   - Bidirectional toggle between Login and License Activation views.

---

## ⚙️ Environment Configuration (`.env`)

Configure `.env` according to your deployment:

```bash
# API Base URL (Use '/api' if backend is reverse-proxied on the same host)
VITE_API_BASE_URL=/api

# Application Branding
VITE_APP_NAME="WhatsApp Business SMS"
VITE_APP_EDITION="Meta Official Cloud API Suite"
```

---

## 🚀 Building & Deploying for Production

### 1. Build Production Assets:
```bash
npm install
npm run build
```
This produces optimized, minified production assets in the `dist/` folder:
- `dist/index.html`
- `dist/assets/index-[hash].js`
- `dist/assets/index-[hash].css`

---

### 2. Web Server Deployment Options

#### Option A: Deploying on Windows Server (IIS)
1. Copy the contents of `frontend/dist` to your IIS website directory (e.g. `C:\inetpub\wwwroot\whatsapp-sms`).
2. Add a `web.config` file to handle SPA client-side routing and reverse-proxying `/api`:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<configuration>
  <system.webServer>
    <rewrite>
      <rules>
        <rule name="ReverseProxyToBackend" stopProcessing="true">
          <match url="^api/(.*)" />
          <action type="Rewrite" url="http://localhost:5000/api/{R:1}" />
        </rule>
        <rule name="React SPA Routes" stopProcessing="true">
          <match url=".*" />
          <conditions logicalGrouping="MatchAll">
            <add input="{REQUEST_FILENAME}" matchType="IsFile" negate="true" />
            <add input="{REQUEST_FILENAME}" matchType="IsDirectory" negate="true" />
          </conditions>
          <action type="Rewrite" url="/" />
        </rule>
      </rules>
    </rewrite>
  </system.webServer>
</configuration>
```

#### Option B: Deploying on Linux (Nginx)
```nginx
server {
    listen 80;
    server_name your-domain.com;

    root /var/www/whatsapp-cloud-frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api/ {
        proxy_pass http://127.0.0.1:5000/api/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

#### Option C: Serving with Node `serve`
```bash
npm install -g serve
serve -s dist -l 3000
```

