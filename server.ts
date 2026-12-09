import express from 'express';
import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import JSZip from 'jszip';
import dotenv from 'dotenv';
import type {
  ClipboardNoteItem,
  ConnectedDevice,
  DeviceRole,
  FileTransferItem,
  ServerWsEvent,
  SessionSnapshot,
} from './src/types/transfer.ts';

dotenv.config();

const PORT = 3000;
const TEMP_ROOT = path.join(os.tmpdir(), 'airbridge-pc');
const MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
const SESSION_TTL_MS = 45 * 60 * 1000; // 45 minutes

fs.mkdirSync(TEMP_ROOT, { recursive: true });

interface InternalTransferRecord extends FileTransferItem {
  diskPath: string;
}

interface ClientConnection {
  id: string;
  role: DeviceRole;
  deviceName: string;
  connectedAt: number;
  ws: WebSocket;
}

interface PairingSession {
  code: string;
  createdAt: number;
  lastActivityAt: number;
  clients: Map<string, ClientConnection>;
  transfers: Map<string, InternalTransferRecord>;
  notes: ClipboardNoteItem[];
}

const sessions = new Map<string, PairingSession>();

function isValidCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

function isValidId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{6,64}$/.test(id);
}

function sanitizeFilename(rawName: string): string {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawName);
    } catch {
      return rawName;
    }
  })();
  const base = path.basename(decoded).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  return base.length > 0 ? base.slice(0, 180) : `file_${Date.now()}`;
}

function getOrCreateSession(code: string): PairingSession {
  let session = sessions.get(code);
  if (!session) {
    session = {
      code,
      createdAt: Date.now(),
      lastActivityAt: Date.now(),
      clients: new Map(),
      transfers: new Map(),
      notes: [],
    };
    sessions.set(code, session);
  }
  session.lastActivityAt = Date.now();
  return session;
}

function toPublicTransfer(record: InternalTransferRecord): FileTransferItem {
  const { diskPath: _ignored, ...rest } = record;
  return rest;
}

function buildSnapshot(session: PairingSession): SessionSnapshot {
  const devices: ConnectedDevice[] = Array.from(session.clients.values()).map((c) => ({
    id: c.id,
    role: c.role,
    deviceName: c.deviceName,
    connectedAt: c.connectedAt,
  }));
  const transfers = Array.from(session.transfers.values())
    .map(toPublicTransfer)
    .sort((a, b) => b.createdAt - a.createdAt);

  return {
    code: session.code,
    createdAt: session.createdAt,
    devices,
    transfers,
    notes: [...session.notes].sort((a, b) => b.createdAt - a.createdAt),
  };
}

function broadcast(session: PairingSession, event: ServerWsEvent, excludeClientId?: string): void {
  const payload = JSON.stringify(event);
  for (const client of session.clients.values()) {
    if (excludeClientId && client.id === excludeClientId) continue;
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  }
}

function sendWs(ws: WebSocket, event: ServerWsEvent): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(event));
  }
}

function cleanupSessionFiles(code: string): void {
  const dir = path.join(TEMP_ROOT, code);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

setInterval(() => {
  const now = Date.now();
  for (const [code, session] of sessions.entries()) {
    if (session.clients.size === 0 && now - session.lastActivityAt > SESSION_TTL_MS) {
      cleanupSessionFiles(code);
      sessions.delete(code);
    }
  }
}, 5 * 60 * 1000);

function generatePowerShellCompanion(): string {
  return `# AirBridge PC — Local Wi-Fi File Receiver for Windows 10/11
# Zero dependencies required. Uses built-in Windows .NET HttpListener.

$ErrorActionPreference = "Stop"
$Port = 8787
$SaveFolder = Join-Path $env:USERPROFILE "Downloads\\AirBridge Transfers"
if (-not (Test-Path $SaveFolder)) {
    New-Item -ItemType Directory -Path $SaveFolder -Force | Out-Null
}

function Get-LocalIPv4 {
    $ip = Get-NetIPAddress -AddressFamily IPv4 |
        Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.InterfaceAlias -notlike "*vEthernet*" } |
        Select-Object -First 1 -ExpandProperty IPAddress
    if (-not $ip) { $ip = "127.0.0.1" }
    return $ip
}

$LocalIP = Get-LocalIPv4
$LocalUrl = "http://$($LocalIP):$($Port)/"

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://+:$($Port)/")
try {
    $Listener.Start()
} catch {
    $Listener = New-Object System.Net.HttpListener
    $Listener.Prefixes.Add("http://localhost:$($Port)/")
    $Listener.Start()
    $LocalUrl = "http://localhost:$($Port)/"
    Write-Host "Notice: Run as Administrator to bind to all Wi-Fi interfaces, or allow port $Port in Windows Firewall." -ForegroundColor Yellow
}

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  AirBridge PC — Local Windows Receiver Running" -ForegroundColor White
Write-Host "  Saving iPhone files directly to: $SaveFolder" -ForegroundColor Green
Write-Host "  Open on iPhone Safari (same Wi-Fi): $LocalUrl" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Press Ctrl+C to stop the receiver." -ForegroundColor Gray

Start-Process "http://localhost:$($Port)/pc"

$MobileHtml = @"
<!doctype html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>AirBridge PC — Send from iPhone</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; padding: 24px; background: #F4F6F9; color: #0F172A; }
    .card { max-width: 460px; margin: 0 auto; background: #fff; border: 1px solid #E2E8F0; border-radius: 16px; padding: 24px; }
    h1 { font-size: 20px; margin: 0 0 8px; }
    p { font-size: 14px; color: #475569; margin: 0 0 20px; }
    .btn { display: block; width: 100%; box-sizing: border-box; text-align: center; background: #0067C0; color: #fff; font-weight: 600; padding: 16px; border-radius: 12px; border: 0; font-size: 16px; cursor: pointer; }
    .list { margin-top: 16px; font-size: 13px; color: #334155; }
    .row { padding: 10px 0; border-bottom: 1px solid #E2E8F0; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Send Files to Windows PC</h1>
    <p>Files save straight into Downloads\\AirBridge Transfers over Wi-Fi.</p>
    <input id="picker" type="file" multiple style="display:none" />
    <button class="btn" onclick="document.getElementById('picker').click()">Select Photos, Videos, or Files</button>
    <div id="list" class="list"></div>
  </div>
  <script>
    const picker = document.getElementById('picker');
    const list = document.getElementById('list');
    picker.addEventListener('change', async () => {
      for (const file of picker.files) {
        const row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = '<span>' + file.name + '</span><span>Uploading...</span>';
        list.prepend(row);
        const res = await fetch('/upload?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file
        });
        row.lastChild.textContent = res.ok ? 'Saved to PC' : 'Failed';
      }
      picker.value = '';
    });
  </script>
</body>
</html>
"@

$PcHtml = @"
<!doctype html>
<html>
<head>
  <title>AirBridge PC — Local Windows Receiver</title>
  <style>
    body { font-family: 'Segoe UI', sans-serif; margin: 0; padding: 40px; background: #F4F6F9; color: #0F172A; }
    .wrap { max-width: 720px; margin: 0 auto; background: #fff; border: 1px solid #E2E8F0; border-radius: 16px; padding: 32px; }
    h1 { margin: 0 0 8px; font-size: 24px; }
    .url { font-family: Consolas, monospace; font-size: 20px; background: #EFF6FF; color: #0067C0; padding: 14px 18px; border-radius: 10px; display: inline-block; margin: 16px 0; }
    .note { color: #475569; font-size: 14px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>AirBridge PC Local Wi-Fi Receiver</h1>
    <p class="note">Open Safari on your iPhone (connected to the same Wi-Fi) and visit:</p>
    <div class="url">$LocalUrl</div>
    <p class="note">Every photo, video, or document you pick on your iPhone saves immediately to:<br><strong>$SaveFolder</strong></p>
  </div>
</body>
</html>
"@

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $Req = $Context.Request
        $Res = $Context.Response

        if ($Req.HttpMethod -eq "GET" -and $Req.Url.AbsolutePath -eq "/pc") {
            $Bytes = [System.Text.Encoding]::UTF8.GetBytes($PcHtml)
            $Res.ContentType = "text/html; charset=utf-8"
            $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
            $Res.Close()
        }
        elseif ($Req.HttpMethod -eq "GET" -and $Req.Url.AbsolutePath -eq "/") {
            $Bytes = [System.Text.Encoding]::UTF8.GetBytes($MobileHtml)
            $Res.ContentType = "text/html; charset=utf-8"
            $Res.OutputStream.Write($Bytes, 0, $Bytes.Length)
            $Res.Close()
        }
        elseif ($Req.HttpMethod -eq "POST" -and $Req.Url.AbsolutePath -eq "/upload") {
            $RawName = $Req.QueryString["name"]
            if (-not $RawName) { $RawName = "iphone_file_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
            $SafeName = [System.IO.Path]::GetFileName([System.Uri]::UnescapeDataString($RawName))
            $TargetPath = Join-Path $SaveFolder $SafeName
            $Fs = [System.IO.File]::Create($TargetPath)
            $Req.InputStream.CopyTo($Fs)
            $Fs.Close()
            Write-Host "[Received] $SafeName -> $TargetPath" -ForegroundColor Green
            $OkBytes = [System.Text.Encoding]::UTF8.GetBytes('{"ok":true}')
            $Res.ContentType = "application/json"
            $Res.OutputStream.Write($OkBytes, 0, $OkBytes.Length)
            $Res.Close()
        }
        else {
            $Res.StatusCode = 404
            $Res.Close()
        }
    }
} finally {
    $Listener.Stop()
}
`;
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  app.use(express.json({ limit: '2mb' }));

  // Check if a 6-digit pairing session exists / create one
  app.post('/api/sessions', (req, res) => {
    const requestedCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const code = isValidCode(requestedCode)
      ? requestedCode
      : String(crypto.randomInt(100000, 999999));

    const session = getOrCreateSession(code);
    res.json({ code: session.code, createdAt: session.createdAt });
  });

  app.get('/api/sessions/:code', (req, res) => {
    const { code } = req.params;
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Invalid 6-digit pairing code.' });
      return;
    }
    const session = sessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Pairing session not found or expired.' });
      return;
    }
    res.json(buildSnapshot(session));
  });

  // Streaming binary file upload from iPhone -> Server -> Real-time WebSocket notification to PC
  app.post('/api/sessions/:code/upload', (req, res) => {
    const { code } = req.params;
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Invalid pairing code.' });
      return;
    }

    const session = sessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'No active Windows receiver for this pairing code.' });
      return;
    }

    const rawFileId = String(req.headers['x-file-id'] || crypto.randomUUID());
    const fileId = isValidId(rawFileId) ? rawFileId : crypto.randomUUID().replace(/-/g, '');
    const fileName = sanitizeFilename(String(req.headers['x-file-name'] || 'iphone-file'));
    const mimeType = String(req.headers['x-file-type'] || 'application/octet-stream').slice(0, 120);
    const declaredSize = Number(req.headers['x-file-size'] || 0);
    const senderName = String(req.headers['x-device-name'] || 'iPhone').slice(0, 60);

    if (declaredSize > MAX_FILE_SIZE_BYTES) {
      res.status(413).json({ error: 'File exceeds the 500 MB per-file limit.' });
      return;
    }

    const sessionDir = path.join(TEMP_ROOT, code);
    fs.mkdirSync(sessionDir, { recursive: true });
    const diskPath = path.resolve(sessionDir, fileId);
    if (!diskPath.startsWith(path.resolve(sessionDir))) {
      res.status(400).json({ error: 'Invalid file identifier.' });
      return;
    }

    const record: InternalTransferRecord = {
      id: fileId,
      name: fileName,
      size: declaredSize,
      bytesReceived: 0,
      mimeType,
      status: 'uploading',
      senderName,
      createdAt: Date.now(),
      diskPath,
    };

    session.transfers.set(fileId, record);
    session.lastActivityAt = Date.now();
    broadcast(session, { type: 'transfer:started', transfer: toPublicTransfer(record) });

    const writeStream = fs.createWriteStream(diskPath);
    let bytesReceived = 0;
    let lastProgressBroadcast = 0;
    let aborted = false;

    req.on('data', (chunk: Buffer) => {
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_FILE_SIZE_BYTES) {
        aborted = true;
        req.destroy(new Error('File size limit exceeded'));
        return;
      }
      record.bytesReceived = bytesReceived;
      const now = Date.now();
      if (now - lastProgressBroadcast >= 120) {
        lastProgressBroadcast = now;
        broadcast(session, {
          type: 'transfer:progress',
          fileId,
          bytesReceived,
          size: declaredSize > 0 ? declaredSize : bytesReceived,
        });
      }
    });

    req.on('aborted', () => {
      aborted = true;
      writeStream.destroy();
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      record.status = 'error';
      record.errorMessage = 'Upload interrupted';
      broadcast(session, { type: 'transfer:error', fileId, message: 'Upload interrupted' });
    });

    writeStream.on('error', (err) => {
      aborted = true;
      if (fs.existsSync(diskPath)) fs.unlinkSync(diskPath);
      record.status = 'error';
      record.errorMessage = err.message;
      broadcast(session, { type: 'transfer:error', fileId, message: 'Failed to write file' });
      if (!res.headersSent) {
        res.status(500).json({ error: 'Failed to store uploaded file.' });
      }
    });

    writeStream.on('finish', () => {
      if (aborted) return;
      record.size = declaredSize > 0 ? declaredSize : bytesReceived;
      record.bytesReceived = bytesReceived;
      record.status = 'ready';
      session.lastActivityAt = Date.now();
      broadcast(session, { type: 'transfer:ready', transfer: toPublicTransfer(record) });
      res.status(201).json({ transfer: toPublicTransfer(record) });
    });

    req.pipe(writeStream);
  });

  // Download or preview a transferred file on the Windows PC
  app.get('/api/sessions/:code/files/:fileId', (req, res) => {
    const { code, fileId } = req.params;
    if (!isValidCode(code) || !isValidId(fileId)) {
      res.status(400).json({ error: 'Invalid request parameters.' });
      return;
    }

    const session = sessions.get(code);
    const record = session?.transfers.get(fileId);
    if (!session || !record || !fs.existsSync(record.diskPath)) {
      res.status(404).json({ error: 'File not found or already cleared.' });
      return;
    }

    const inline = req.query.inline === '1';
    const encodedName = encodeURIComponent(record.name);
    res.setHeader('Content-Type', record.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${inline ? 'inline' : 'attachment'}; filename="${record.name.replace(/"/g, '')}"; filename*=UTF-8''${encodedName}`
    );
    fs.createReadStream(record.diskPath).pipe(res);
  });

  // Mark a file as saved to the Windows folder
  app.post('/api/sessions/:code/files/:fileId/ack', (req, res) => {
    const { code, fileId } = req.params;
    if (!isValidCode(code) || !isValidId(fileId)) {
      res.status(400).json({ error: 'Invalid parameters.' });
      return;
    }
    const session = sessions.get(code);
    const record = session?.transfers.get(fileId);
    if (!session || !record) {
      res.status(404).json({ error: 'Transfer not found.' });
      return;
    }
    record.status = 'saved';
    record.savedAt = Date.now();
    broadcast(session, { type: 'transfer:saved', fileId, savedAt: record.savedAt });
    res.json({ ok: true, savedAt: record.savedAt });
  });

  // Delete a single file from the relay cache
  app.delete('/api/sessions/:code/files/:fileId', (req, res) => {
    const { code, fileId } = req.params;
    if (!isValidCode(code) || !isValidId(fileId)) {
      res.status(400).json({ error: 'Invalid parameters.' });
      return;
    }
    const session = sessions.get(code);
    const record = session?.transfers.get(fileId);
    if (!session || !record) {
      res.status(404).json({ error: 'Transfer not found.' });
      return;
    }
    if (fs.existsSync(record.diskPath)) {
      fs.unlinkSync(record.diskPath);
    }
    session.transfers.delete(fileId);
    broadcast(session, { type: 'transfer:removed', fileId });
    res.json({ ok: true });
  });

  // Download all received files in a single ZIP archive
  app.get('/api/sessions/:code/archive.zip', async (req, res) => {
    const { code } = req.params;
    if (!isValidCode(code)) {
      res.status(400).json({ error: 'Invalid code.' });
      return;
    }
    const session = sessions.get(code);
    if (!session) {
      res.status(404).json({ error: 'Session not found.' });
      return;
    }

    const readyFiles = Array.from(session.transfers.values()).filter(
      (f) => (f.status === 'ready' || f.status === 'saved') && fs.existsSync(f.diskPath)
    );
    if (readyFiles.length === 0) {
      res.status(404).json({ error: 'No files ready to archive.' });
      return;
    }

    const zip = new JSZip();
    const usedNames = new Map<string, number>();
    for (const file of readyFiles) {
      const count = usedNames.get(file.name) ?? 0;
      usedNames.set(file.name, count + 1);
      const ext = path.extname(file.name);
      const base = path.basename(file.name, ext);
      const entryName = count === 0 ? file.name : `${base} (${count})${ext}`;
      zip.file(entryName, fs.createReadStream(file.diskPath));
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="AirBridge-iPhone-${code}.zip"`);
    zip.generateNodeStream({ type: 'nodebuffer', streamFiles: true }).pipe(res);
  });

  // Downloadable Windows Native Local-LAN Companion Bundle (.zip with .bat + .ps1)
  app.get('/api/windows-companion.zip', async (_req, res) => {
    const zip = new JSZip();
    const batLauncher = `@echo off
title AirBridge PC — Local Windows Receiver
echo Starting AirBridge Local Wi-Fi Receiver...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge-Local-Receiver.ps1"
pause
`;
    const readmeText = `AirBridge PC — Standalone Windows Local-Wi-Fi Receiver
====================================================

1. Extract this folder anywhere on your Windows 10 or Windows 11 PC.
2. Double-click "Start-AirBridge.bat".
3. A browser window will open showing your PC's local Wi-Fi URL (for example http://192.168.1.42:8787/).
4. Open that URL in Safari on your iPhone (on the same Wi-Fi network) and select photos, videos, or documents.
5. Every file saves directly into: %USERPROFILE%\\Downloads\\AirBridge Transfers

Note: If Windows Defender Firewall prompts on first launch, allow Private Networks so your iPhone can reach your PC over local Wi-Fi.
`;

    zip.file('Start-AirBridge.bat', batLauncher);
    zip.file('AirBridge-Local-Receiver.ps1', generatePowerShellCompanion());
    zip.file('README.txt', readmeText);

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="AirBridge-Windows-Receiver.zip"');
    res.send(buffer);
  });

  // WebSocket signaling & real-time state updates
  wss.on('connection', (ws, req) => {
    const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const code = (requestUrl.searchParams.get('code') || '').trim();
    const roleParam = requestUrl.searchParams.get('role');
    const role: DeviceRole = roleParam === 'phone' ? 'phone' : 'pc';
    const deviceName = (requestUrl.searchParams.get('deviceName') || (role === 'pc' ? 'Windows PC' : 'iPhone')).slice(0, 60);

    if (!isValidCode(code)) {
      sendWs(ws, { type: 'session:error', message: 'Invalid 6-digit pairing code.' });
      ws.close();
      return;
    }

    if (role === 'phone' && !sessions.has(code)) {
      sendWs(ws, {
        type: 'session:error',
        message: 'No Windows PC is listening on that 6-digit code. Check the code on your PC screen.',
      });
      ws.close();
      return;
    }

    const session = getOrCreateSession(code);
    const clientId = crypto.randomUUID();
    const client: ClientConnection = {
      id: clientId,
      role,
      deviceName,
      connectedAt: Date.now(),
      ws,
    };

    session.clients.set(clientId, client);
    session.lastActivityAt = Date.now();

    // Send full initial state to joining client
    sendWs(ws, {
      type: 'session:state',
      payload: buildSnapshot(session),
      selfId: clientId,
    });

    // Notify other peers in the room
    broadcast(
      session,
      {
        type: 'peer:joined',
        device: {
          id: client.id,
          role: client.role,
          deviceName: client.deviceName,
          connectedAt: client.connectedAt,
        },
      },
      clientId
    );

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; id?: string; text?: string };
        session.lastActivityAt = Date.now();

        if (msg.type === 'note:send' && typeof msg.text === 'string') {
          const cleanText = msg.text.trim().slice(0, 20000);
          if (!cleanText) return;

          const noteId = typeof msg.id === 'string' && isValidId(msg.id) ? msg.id : crypto.randomUUID();
          // Idempotency guard
          if (session.notes.some((n) => n.id === noteId)) return;

          const note: ClipboardNoteItem = {
            id: noteId,
            text: cleanText,
            fromRole: role,
            fromName: deviceName,
            createdAt: Date.now(),
          };
          session.notes.unshift(note);
          if (session.notes.length > 50) session.notes.length = 50;

          broadcast(session, { type: 'note:received', note });
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      session.clients.delete(clientId);
      session.lastActivityAt = Date.now();
      broadcast(session, { type: 'peer:left', deviceId: clientId });
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AirBridge PC server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
