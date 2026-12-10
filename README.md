# AirBridge PC

AirBridge PC is a wireless bidirectional file transfer application between your iPhone and Windows PC. Send photos, videos, documents, and clipboard notes from your iPhone to your PC—or from your PC to your iPhone—without cables or iTunes, either live through the web workspace or over your local Wi-Fi network using the downloadable standalone Windows receiver.

---

## Live App & Download

- **Open Live Web App (Development Preview)**: [Launch AirBridge PC](https://ais-dev-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app) — Open in Windows Edge/Chrome (or click **Install App** in the address bar to pin as a standalone Windows desktop app).
- **Direct `.zip` Download (Live Preview Server)**: [Download AirBridge-Windows-Receiver.zip](https://ais-dev-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app/downloads/AirBridge-Windows-Receiver.zip)
- **Download Directly from GitHub (`.zip`)**: [Download AirBridge-Windows-Receiver.zip on GitHub](./public/downloads/AirBridge-Windows-Receiver.zip?raw=true)  
  *(If you have published/shared the app in AI Studio, the public shared URL is `https://ais-pre-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app`. If your project is hosted on GitHub, replace `<your-username>/<your-repo>` with your GitHub repo path: `https://github.com/<your-username>/<your-repo>/raw/main/public/downloads/AirBridge-Windows-Receiver.zip`)*

**What's inside `AirBridge-Windows-Receiver.zip`:**
- `Start-AirBridge.bat` — One-click launcher for Windows 10 and Windows 11.
- `AirBridge-Local-Receiver.ps1` — Zero-dependency PowerShell `.NET HttpListener` server that saves iPhone uploads directly into `%USERPROFILE%\Downloads\AirBridge Transfers` over your local Wi-Fi.
- `README.txt` — Quick-start instructions.

---

## Features

- **QR Code & 6-Digit Pairing**: Open AirBridge PC on Windows to generate a 6-digit pairing code and scannable QR code (`/?pair=CODE`).
- **Real-Time Transfer Queue**: Files stream from iPhone Safari to your PC with live byte-level progress updates over WebSockets.
- **Direct Windows Folder Auto-Save**: In Microsoft Edge or Google Chrome on Windows, select a local folder (such as `Downloads` or `Pictures`) to automatically write incoming iPhone files directly to disk.
- **Received Library & Previews**: Filter received files by type (`Photos`, `Videos`, `Documents`, `Other`), search by filename, preview images and videos in-app, or bundle multiple files into a single `.zip` download.
- **Bidirectional Clipboard Bridge**: Share URLs, verification codes, and notes in real time between your iPhone and Windows PC.
- **Standalone Windows Desktop Options**:
  - **Pin as a Windows App**: Includes a Web App Manifest (`/manifest.json`) so Microsoft Edge or Google Chrome can install AirBridge PC as a standalone Windows desktop window.
  - **Download Local-Wi-Fi Receiver (`.zip`)**: Generates `AirBridge-Windows-Receiver.zip` containing `Start-AirBridge.bat` and `AirBridge-Local-Receiver.ps1`, a zero-dependency Windows PowerShell receiver using `.NET HttpListener` that saves iPhone uploads directly into `%USERPROFILE%\Downloads\AirBridge Transfers` over your local Wi-Fi.

---

## How It Works

### 1. Transferring via the Web Workspace

1. **Open on Windows PC**: Launch the app in your desktop browser. It registers a 6-digit session code (`POST /api/sessions`) and opens a WebSocket room on `/ws` with `role=pc`.
2. **Pair Your iPhone**:
   - Point your iPhone Camera at the QR code on your PC screen and tap the link, or
   - Open the app URL in iPhone Safari and enter the 6-digit pairing code.
   - Mobile iOS devices and `?pair=CODE` URLs automatically open in **iPhone Sender Mode**.
3. **Select & Send Files**:
   - Tap **Select Photos, Videos, or Files** on your iPhone to pick items from your Photo Library or Files app.
   - Each file uploads via raw binary `XMLHttpRequest` (`POST /api/sessions/:code/upload`), providing upload progress on your iPhone while the server streams the bytes to a temporary session directory and broadcasts `transfer:progress` and `transfer:ready` events over WebSockets to your PC.
4. **Save on Windows**:
   - If you picked a Windows folder via **Choose Save Folder** (File System Access API) and enabled auto-save, your PC downloads the file automatically, writes it straight to that folder, and sends `POST /api/sessions/:code/files/:fileId/ack`.
   - Otherwise, click **Save** on any file or **Download All (.zip)** to download an archive (`GET /api/sessions/:code/archive.zip`).

### 2. Using the Standalone Local-Wi-Fi Windows Receiver

1. Open the **Windows Desktop App** tab in the sidebar.
2. Click **Download Windows Receiver (.zip)** (`GET /api/windows-companion.zip`).
3. Extract the `.zip` on Windows 10 or Windows 11 and double-click `Start-AirBridge.bat`.
4. The PowerShell script starts a local HTTP server on port `8787`, opens a local receiver page in your browser, and displays your PC's local Wi-Fi URL (for example, `http://192.168.1.x:8787/`).
5. Open that URL in Safari on your iPhone (connected to the same Wi-Fi network) to upload files directly into `%USERPROFILE%\Downloads\AirBridge Transfers` at local network speed.

---

## Architecture Overview

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Server & Relay** | Node.js, Express (`server.ts`) | Serves the Vite/React frontend, handles streaming binary file uploads (up to 500 MB per file), creates `.zip` archives (`jszip`), and packages the PowerShell Windows receiver. |
| **Real-Time Sync** | WebSockets (`ws` on `/ws`) | Manages 6-digit pairing rooms, connected device presence (`peer:joined` / `peer:left`), throttled upload progress (`transfer:progress`), completion events, and bidirectional clipboard notes (`note:send` / `note:received`). |
| **Frontend UI** | React 19, TypeScript, Tailwind CSS v4 | Renders the Windows desktop receiver (`WindowsReceiverView`), mobile iPhone sender (`IphoneSenderView`), QR pairing (`qrcode`), media preview modal, and light/dark theme toggle. |
| **Temp Storage & Cleanup** | OS Temp Directory (`os.tmpdir()/airbridge-pc`) | Stores active session uploads during transfer with filename sanitization and automatic cleanup after 45 minutes of inactivity. |

---

## Key Files

- `server.ts` — Express server, WebSocket hub (`/ws`), streaming file endpoints (`/api/sessions/:code/*`), and Windows companion packager (`/api/windows-companion.zip`).
- `src/App.tsx` — Mode router (Windows PC Receiver vs. iPhone Sender), pairing code registration, and theme persistence.
- `src/hooks/usePairingSession.ts` — WebSocket client with automatic reconnection, session state sync, and Windows File System Access API folder writing.
- `src/components/WindowsReceiverView.tsx` — Desktop receiver workspace (`Receive Files`, `Received Library`, `Clipboard Bridge`, `Windows Desktop App`).
- `src/components/IphoneSenderView.tsx` — Touch-friendly iPhone sender view with `XMLHttpRequest` upload progress and clipboard note sharing.
- `src/components/WindowsAppInstallerView.tsx` — Windows PWA install prompt and standalone `.zip` local-Wi-Fi receiver download view.
- `src/components/QrCodeBox.tsx` — Vector/canvas QR code generator for pairing links.
- `src/components/FilePreviewModal.tsx` — In-app image and video preview dialog.
- `src/types/transfer.ts` — Shared TypeScript interfaces for devices, transfers, clipboard notes, and WebSocket events.
- `public/downloads/AirBridge-Windows-Receiver.zip` — Prebuilt standalone Windows local-Wi-Fi receiver package (`Start-AirBridge.bat`, `AirBridge-Local-Receiver.ps1`, `README.txt`).
- `public/manifest.json` & `public/icon.svg` — PWA manifest and icon for installing as a Windows desktop window.

---

## Running Locally

```bash
# Install dependencies
npm install

# Start the development server (Express + WebSockets + Vite on port 3000)
npm run dev

# Type-check
npm run lint

# Build client assets for production
npm run build

# Run in production mode
NODE_ENV=production npm start
```
