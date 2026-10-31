==============================================================================
 WhatsApp Business SMS — Official Meta Cloud API Platform (Standalone)
 Windows Quick Setup & Execution Guide
==============================================================================

PREREQUISITES:
1. Node.js (v18 or v20+ recommended) -> https://nodejs.org
2. MySQL Server (Running locally or accessible via network)
   Default DB Name: wa_cloud_standalone
   (Tables and schemas are created automatically on first run!)

------------------------------------------------------------------------------
STEP 1: INSTALL DEPENDENCIES (1-Click)
------------------------------------------------------------------------------
Double-click: install.bat
* This will automatically check Node.js, create .env files, and install all 
  backend and frontend dependencies.

------------------------------------------------------------------------------
STEP 2: CONFIGURE DATABASE & PORT (If needed)
------------------------------------------------------------------------------
Open "backend\.env" in Notepad:
- DB_USER=root
- DB_PASSWORD=your_mysql_password
- DB_NAME=wa_cloud_standalone
- SUPER_ADMIN_SERVER_URL=http://localhost:4001 (or your central server URL)

------------------------------------------------------------------------------
STEP 3: START APPLICATION (1-Click)
------------------------------------------------------------------------------
Double-click: start.bat
* This opens both Backend (Port 5000) and Frontend (Port 3000) in separate 
  clean Windows command prompts.

------------------------------------------------------------------------------
STEP 4: OPEN IN BROWSER & ACTIVATE
------------------------------------------------------------------------------
Open your web browser and go to:
http://localhost:3000

On first launch, you will see the License Activation screen:
1. Enter your License ID & Enterprise License Key (generated from Super Admin).
2. Enter your chosen Administrator Password.
3. Click "Activate Enterprise System".

Your WhatsApp Business SMS Platform is now live and fully operational!
==============================================================================

