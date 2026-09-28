# 🚀 WhatsApp REST API - Frontend Developer Integration Guide

This guide contains all endpoints, HTTP methods, request payloads (JSON / Form-Data), and response structures for integrating the WhatsApp REST API with any Frontend framework (React, Vue, Next.js, Flutter, Angular, HTML/JS, etc.).

---

## 📌 Base Configuration

- **Base URL:** `http://<SERVER_IP_OR_DOMAIN>:3002`
- **Interactive Swagger Docs:** `http://<SERVER_IP_OR_DOMAIN>:3002/api-docs`
- **Default Headers:**
  ```http
  Content-Type: application/json
  Accept: application/json
  ```

---

## 1. 🔍 Get Connection Status & User Profile

Check if WhatsApp is connected or if a QR scan is required.

- **Endpoint:** `/api/status`
- **Method:** `GET`

### Response (Connected):
```json
{
  "success": true,
  "connected": true,
  "status": "CONNECTED",
  "authenticated": true,
  "message": "Session is already authenticated",
  "session": "default",
  "name": "Shivani Sharma",
  "number": "919876543210",
  "user": {
    "name": "Shivani Sharma",
    "number": "919876543210",
    "wid": "919876543210@c.us",
    "platform": "android"
  }
}
```

### Response (Disconnected / Needs QR Scan):
```json
{
  "success": true,
  "connected": false,
  "status": "QR_READY",
  "authenticated": false,
  "message": "Scan QR code with WhatsApp",
  "session": "default",
  "name": null,
  "number": null,
  "user": null
}
```

---

## 2. 📱 Get QR Code for WhatsApp Login

Use this endpoint to render the QR code on the frontend for login.

- **Endpoint:** `/api/qr?format=json`
- **Method:** `GET`

### Response:
```json
{
  "connected": false,
  "status": "QR_READY",
  "authenticated": false,
  "message": "Scan QR code with WhatsApp",
  "session": "default",
  "qr": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...",
  "qrText": "2@X1a2b3c4d5e..."
}
```

> 💡 **Frontend Tip:** You can display the Base64 image directly in an HTML image tag:
> `<img src={data.qr} alt="Scan WhatsApp QR" />`

---

## 3. 💬 Send Single Text Message

Send a text message to a WhatsApp phone number.

- **Endpoint:** `/api/send-message`
- **Method:** `POST`
- **Header:** `Content-Type: application/json`

### Request Body:
```json
{
  "number": "919876543210",
  "message": "Hello! Your order #12345 has been confirmed."
}
```

### Response (Success 200):
```json
{
  "success": true,
  "messageId": "3EB0123456789ABC",
  "status": "sent",
  "to": "919876543210"
}
```

### Response (Error 400/500):
```json
{
  "success": false,
  "error": "Phone number '919876543210' is not registered on WhatsApp"
}
```

---

## 4. 📢 Send Bulk Text Messages

Send text messages to multiple phone numbers with an optional delay (to prevent spam bans).

- **Endpoint:** `/api/send-bulk`
- **Method:** `POST`
- **Header:** `Content-Type: application/json`

### Request Body:
```json
{
  "numbers": ["919876543210", "919876543211", "919876543212"],
  "message": "Special Offer! Get 20% discount today.",
  "delayMs": 2000
}
```

### Response (Success 200):
```json
{
  "success": true,
  "total": 3,
  "sentCount": 3,
  "failedCount": 0,
  "results": [
    { "number": "919876543210", "status": "sent", "messageId": "3EB01" },
    { "number": "919876543211", "status": "sent", "messageId": "3EB02" },
    { "number": "919876543212", "status": "sent", "messageId": "3EB03" }
  ]
}
```

---

## 5. 🖼️ Send Photo / Image

Send image via Image URL, Base64 string, or File Upload (Multipart Form Data).

- **Endpoint:** `/api/send-photo` (or `/api/send-image`)
- **Method:** `POST`

### Option A: JSON Body (URL or Base64)
- **Header:** `Content-Type: application/json`
```json
{
  "number": "919876543210",
  "path": "https://example.com/sample-image.jpg",
  "caption": "Check out this picture!"
}
```

### Option B: Form Data (Direct File Upload from Input Field)
- **Header:** `Content-Type: multipart/form-data`
- **Fields:**
  - `number`: `919876543210`
  - `caption`: `Photo caption`
  - `file`: *(select file)*

### Response (Success 200):
```json
{
  "success": true,
  "message": "Photo sent successfully",
  "status": "sent",
  "messageId": "3EB09988776655",
  "to": "919876543210",
  "session": "default"
}
```

---

## 6. 🎥 Send Video

Send video via Video URL or File Upload.

- **Endpoint:** `/api/send-video`
- **Method:** `POST`
- **Header:** `Content-Type: application/json`

### Request Body:
```json
{
  "number": "919876543210",
  "path": "https://example.com/demo-video.mp4",
  "caption": "Watch this video!"
}
```

---

## 7. 📄 Send Document / File (PDF, Excel, Word, ZIP)

Send documents and files to a recipient.

- **Endpoint:** `/api/send-document` (or `/api/send-file`)
- **Method:** `POST`
- **Header:** `Content-Type: application/json`

### Request Body:
```json
{
  "number": "919876543210",
  "path": "https://example.com/invoice.pdf",
  "caption": "Here is your invoice"
}
```

---

## 8. 🚪 Logout Session

Logout from current WhatsApp session and clear session credentials.

- **Endpoint:** `/api/logout`
- **Method:** `POST`

### Response:
```json
{
  "success": true,
  "message": "Logged out successfully. Auth state cleared."
}
```

---

## 🔑 Frontend Implementation Tips

1. **Phone Numbers:** Send phone numbers with Country Code (e.g. `919876543210` for India, `14155552671` for US). Symbols like `+`, `-`, or spaces are automatically stripped out.
2. **Polling QR Code & Connection:** On the login screen, poll `GET /api/qr?format=json` every 5 seconds until `connected === true`.
3. **HTTP Method Notice:** Always use **`POST`** for sending messages, photos, videos, documents, or logging out. Use **`GET`** only for checking status and fetching QR code.
