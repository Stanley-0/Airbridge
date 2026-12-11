# AirBridge PC

AirBridge PC is a wireless bidirectional file transfer application between your iPhone and Windows PC. Send photos, videos, documents, and clipboard notes from your iPhone to your PC—or from your PC to your iPhone—without cables or iTunes, either live through the web workspace or over your local Wi-Fi network using the downloadable standalone Windows receiver.

---

## Live App & Download

- **Open Live Web App (Development Preview)**: [Launch AirBridge PC](https://ais-dev-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app) — Open in Windows Edge/Chrome (or click **Install App** in the address bar to pin as a standalone Windows desktop app).
- **Direct Windows `.zip` Download (Live Preview Server)**: [Download AirBridge-Windows-Receiver.zip](https://ais-dev-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app/downloads/AirBridge-Windows-Receiver.zip)
- **Direct SwiftUI iPhone `.zip` Download (Live Preview Server)**: [Download AirBridge-iPhone-SwiftUI.zip](https://ais-dev-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app/downloads/AirBridge-iPhone-SwiftUI.zip)
- **Download from GitHub (`.zip`)**:
  - Windows App: [AirBridge-Windows-Receiver.zip](./public/downloads/AirBridge-Windows-Receiver.zip?raw=true)
  - SwiftUI iPhone App: [AirBridge-iPhone-SwiftUI.zip](./public/downloads/AirBridge-iPhone-SwiftUI.zip?raw=true)  
  *(If you have published/shared the app in AI Studio, the public shared URL is `https://ais-pre-m2goqcx4vkjinn4dufg3ba-202479436807.europe-west1.run.app`. If your project is hosted on GitHub, replace `<your-username>/<your-repo>` with your GitHub repo path: `https://github.com/<your-username>/<your-repo>/raw/main/public/downloads/AirBridge-Windows-Receiver.zip`)*

**What's inside `AirBridge-Windows-Receiver.zip`:**
- `Setup-AirBridgePC.bat` & `AirBridgeSetup.cs` — **Windows Setup Wizard**: Installs `AirBridgePC.exe` into `%LOCALAPPDATA%\Programs\AirBridgePC`, creates Start Menu & Desktop shortcuts, generates `Uninstall-AirBridgePC.bat`, and launches the app with zero Admin elevation required.
- `Launch-AirBridgePC-App.bat` & `AirBridgePC.cs` — Portable native Windows Desktop GUI App launcher (runs directly without installing).
- `Start-AirBridge.bat` & `AirBridge-Local-Receiver.ps1` — Zero-dependency PowerShell `.NET TcpListener` local-Wi-Fi server (browser-based fallback).
- `qrcode.min.js` & `README.txt` — Offline QR helper and quick-start instructions.

**What's inside `AirBridge-iPhone-SwiftUI.zip` (`ios-app/AirBridgeiOS/`):**
- Complete native iOS 16+ **SwiftUI** Xcode project (`AirBridgeiOS.xcodeproj`) with `ConnectView` (QR Scanner + recent PC quick-reconnect), `SendToPCView` (`PhotosPicker` + `fileImporter` + live upload progress), `FromPCView` (searchable PC inbox + iOS Share Sheet saver), and `NotesBridgeView` (one-tap clipboard paste & send).

---

## Features

- **Windows Setup Wizard (`Setup-AirBridgePC.bat`)**: Guided WinForms installer that compiles `AirBridgePC.exe`, lets you pick an install location, adds Start Menu & Desktop shortcuts, and includes a clean uninstaller.
- **Native SwiftUI iPhone App (`AirBridgeiOS`)**: Clean Apple-native SwiftUI interface (`NavigationStack`, `TabView`, `PhotosPicker`, `AVFoundation` QR scanner with flashlight toggle, `.fileImporter`, pull-to-refresh `From PC` inbox, and clipboard notes) pairing directly with `AirBridgePC.exe` over local Wi-Fi.
- **Native Windows Desktop App (`AirBridgePC.exe`)**: True WinForms desktop window with native QR code rendering, system tray icon, **Change Folder** picker, **Send Files to iPhone** button, drag-and-drop onto the window, double-click to open received files, and iPhone notes panel—all running 100% locally over your Wi-Fi router.
- **Bidirectional Transfers (`iPhone ↔ PC`)**: Send photos, 4K videos, and documents from your iPhone to Windows, or drag/select files on your Windows PC and download them on your iPhone under **From PC**.
- **QR Code & 6-Digit Pairing (Web Workspace)**: Open AirBridge PC in a browser to generate a 6-digit pairing code and scannable QR code (`/?pair=CODE`).
- **Direct Windows Folder Auto-Save**: In Microsoft Edge or Google Chrome on Windows, select a local folder to automatically write incoming iPhone files directly to disk.
- **Received Library & Previews**: Filter received files by type (`Photos`, `Videos`, `Documents`, `Other`), search by filename, preview images and videos in-app, or bundle multiple files into a single `.zip` download.
- **Bidirectional Clipboard Bridge**: Share URLs, verification codes, and notes in real time between your iPhone and Windows PC.
- **Pin Web App to Windows**: Includes `/manifest.json` so Edge or Chrome can install the web workspace as a standalone desktop window.

---

## How It Works

### 1. Windows Setup Wizard + SwiftUI iPhone App (`100% Local Wi-Fi`)

1. **On Windows**: Extract `AirBridge-Windows-Receiver.zip` (or open `windows-app/`) and double-click **`Setup-AirBridgePC.bat`** to run the Windows Setup Wizard and install `AirBridgePC.exe`. (Or double-click `Launch-AirBridgePC-App.bat` to run portably without installing.)
2. **On iPhone (SwiftUI App)**: Extract `AirBridge-iPhone-SwiftUI.zip`, open `AirBridgeiOS.xcodeproj` in Xcode on a Mac, choose your Signing Team, and run on your iPhone (or simply scan the QR code with iPhone Camera to use the instant web UI without Xcode).
3. Tap **Scan PC QR Code** inside the SwiftUI app (or enter your PC's Wi-Fi IP shown in `AirBridgePC.exe`).
4. **iPhone → PC**: Pick **Photos & Videos** (Camera Roll) or **Files & Docs** (iCloud / Files) to stream directly into `%USERPROFILE%\Downloads\AirBridge Transfers`.
5. **PC → iPhone**: Drag & drop files onto **AirBridgePC.exe** on Windows, then switch to **From PC** in the SwiftUI app and tap **Save**.

### 2. Transferring via the Web Workspace

1. **Open on Windows PC**: Launch the app in your desktop browser. It registers a 6-digit session code (`POST /api/sessions`) and opens a WebSocket room on `/ws` with `role=pc`.
2. **Pair Your iPhone**:
   - Point your iPhone Camera at the QR code on your PC screen and tap the link, or
   - Open the app URL in iPhone Safari and enter the 6-digit pairing code.
3. **Send Either Way**:
   - **iPhone → PC**: Tap **Photos & Videos** or **Files & Docs** on your iPhone.
   - **PC → iPhone**: Drag & drop files onto the PC workspace or click **Send to iPhone** so they appear under **From PC** on your iPhone.
4. **Save on Windows**:
   - Use **Choose Save Folder** (File System Access API) for automatic saving to disk, or click **Save** / **Download All (.zip)**.

### 3. PowerShell Browser Receiver (`Start-AirBridge.bat`)

- Prefer not to run a compiled `.exe`? Double-click **`Start-AirBridge.bat`** inside the extracted `.zip` to launch `AirBridge-Local-Receiver.ps1`, which runs an inspectable PowerShell local Wi-Fi server on port `8787` and opens a local Edge window.

---

## Architecture Overview

| Layer | Technology | Responsibility |
| --- | --- | --- |
| **Native iPhone App** | SwiftUI, `PhotosUI`, `AVFoundation` (`ios-app/AirBridgeiOS/`) | Native iOS 16+ UI, QR code scanner, Camera Roll / Files picker, live `URLSession` upload progress, PC inbox, and clipboard bridge. |
| **Native Windows App** | C# WinForms (`.NET Framework 4.x`, `windows-app/AirBridgePC.cs`) | Native desktop GUI, built-in QR code renderer, drag-and-drop outbox, system tray icon, and embedded `TcpListener` local HTTP server. |
| **Server & Relay** | Node.js, Express (`server.ts`) | Serves the Vite/React frontend, handles streaming binary file uploads (up to 500 MB per file), creates `.zip` archives (`jszip`), and packages both native `.zip` downloads. |
| **Real-Time Sync** | WebSockets (`ws` on `/ws`) | Manages 6-digit pairing rooms, connected device presence (`peer:joined` / `peer:left`), throttled upload progress (`transfer:progress`), completion events, and bidirectional clipboard notes (`note:send` / `note:received`). |
| **Frontend UI** | React 19, TypeScript, Tailwind CSS v4 | Renders the Windows desktop receiver (`WindowsReceiverView`), mobile iPhone sender (`IphoneSenderView`), QR pairing (`qrcode`), media preview modal, and light/dark theme toggle. |
| **Temp Storage & Cleanup** | OS Temp Directory (`os.tmpdir()/airbridge-pc`) | Stores active session uploads during transfer with filename sanitization and automatic cleanup after 45 minutes of inactivity. |

---

## Key Files

- `ios-app/AirBridgeiOS/` — Complete SwiftUI iOS 16+ Xcode project (`AirBridgeApp.swift`, `ContentView.swift`, `ConnectView.swift`, `SendToPCView.swift`, `FromPCView.swift`, `NotesBridgeView.swift`, `QRScannerView.swift`, `BridgeClient.swift`, `Models.swift`, `Info.plist`).
- `windows-app/AirBridgePC.cs` & `windows-app/Launch-AirBridgePC-App.bat` — Native Windows WinForms desktop application source and one-click `.exe` launcher/compiler.
- `server.ts` — Express server, WebSocket hub (`/ws`), streaming file endpoints (`/api/sessions/:code/*`), and `.zip` packagers (`/api/windows-companion.zip`, `/api/ios-swiftui-app.zip`).
- `src/App.tsx` — Mode router (Windows PC Receiver vs. iPhone Sender), pairing code registration, and theme persistence.
- `src/hooks/usePairingSession.ts` — WebSocket client with automatic reconnection, session state sync, and Windows File System Access API folder writing.
- `src/components/WindowsReceiverView.tsx` — Desktop receiver workspace (`Receive Files`, `Received Library`, `Clipboard Bridge`, `Windows Desktop App`).
- `src/components/IphoneSenderView.tsx` — Touch-friendly bidirectional iPhone web view (`Send to PC`, `From PC`, `Notes`).
- `src/components/WindowsAppInstallerView.tsx` — Windows PWA install prompt and native Windows + SwiftUI iPhone `.zip` downloads.
- `src/components/QrCodeBox.tsx` — Vector/canvas QR code generator for pairing links.
- `src/components/FilePreviewModal.tsx` — In-app image and video preview dialog.
- `src/types/transfer.ts` — Shared TypeScript interfaces for devices, transfers, clipboard notes, and WebSocket events.
- `public/downloads/AirBridge-Windows-Receiver.zip` — Prebuilt Windows desktop app & local-Wi-Fi receiver package.
- `public/downloads/AirBridge-iPhone-SwiftUI.zip` — Prebuilt SwiftUI iPhone Xcode project package.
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
