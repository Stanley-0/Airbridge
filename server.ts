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

function getLocalLanIps(): string[] {
  const nets = os.networkInterfaces();
  const candidates: Array<{ address: string; priority: number }> = [];

  for (const [ifaceName, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    const lowerName = ifaceName.toLowerCase();
    if (
      lowerName.includes('vethernet') ||
      lowerName.includes('wsl') ||
      lowerName.includes('hyper-v') ||
      lowerName.includes('docker') ||
      lowerName.includes('loopback')
    ) {
      continue;
    }

    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (addr.address.startsWith('169.254.')) continue;

      let priority = 3;
      if (addr.address.startsWith('192.168.')) priority = 0;
      else if (addr.address.startsWith('10.')) priority = 1;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(addr.address)) priority = 2;

      if (lowerName.includes('wi-fi') || lowerName.includes('wifi') || lowerName.includes('wlan')) {
        priority -= 0.5;
      }
      candidates.push({ address: addr.address, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  return Array.from(new Set(candidates.map((c) => c.address)));
}

function generatePowerShellCompanion(): string {
  return `# AirBridge PC — Standalone Local Wi-Fi File Receiver for Windows 10/11
# Runs 100% locally on your Windows PC. Zero external installs or Admin rights required.

$ErrorActionPreference = "Stop"
$SaveFolder = Join-Path $env:USERPROFILE "Downloads\\AirBridge Transfers"
$OutboxFolder = Join-Path $SaveFolder "To iPhone"
if (-not (Test-Path $SaveFolder)) {
    New-Item -ItemType Directory -Path $SaveFolder -Force | Out-Null
}
if (-not (Test-Path $OutboxFolder)) {
    New-Item -ItemType Directory -Path $OutboxFolder -Force | Out-Null
}

function Get-LocalWiFiIPs {
    $ips = @()
    try {
        $addrs = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
            Where-Object {
                $_.IPAddress -notlike "127.*" -and
                $_.IPAddress -notlike "169.254.*" -and
                $_.InterfaceAlias -notlike "*vEthernet*" -and
                $_.InterfaceAlias -notlike "*WSL*" -and
                $_.InterfaceAlias -notlike "*Loopback*"
            } |
            Sort-Object -Property @{
                Expression = {
                    if ($_.InterfaceAlias -match "Wi-Fi|Wireless|WLAN") { 0 }
                    elseif ($_.IPAddress -like "192.168.*") { 1 }
                    elseif ($_.IPAddress -like "10.*") { 2 }
                    else { 3 }
                }
            }
        foreach ($a in $addrs) {
            if ($ips -notcontains $a.IPAddress) { $ips += $a.IPAddress }
        }
    } catch {}
    if ($ips.Count -eq 0) { $ips += "127.0.0.1" }
    return $ips
}

$Port = 8787
$Listener = $null
foreach ($candidatePort in @(8787, 8788, 8789, 8790)) {
    try {
        $TryListener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $candidatePort)
        $TryListener.Start()
        $Listener = $TryListener
        $Port = $candidatePort
        break
    } catch {
        if ($TryListener) { try { $TryListener.Stop() } catch {} }
    }
}

if (-not $Listener) {
    Write-Host "Could not bind to ports 8787-8790. Close any other AirBridge instance and try again." -ForegroundColor Red
    exit 1
}

$LanIPs = Get-LocalWiFiIPs
$PrimaryIP = $LanIPs[0]
$LocalUrl = "http://$($PrimaryIP):$($Port)/"
$PcUrl = "http://127.0.0.1:$($Port)/pc"
$QrScriptPath = Join-Path $PSScriptRoot "qrcode.min.js"
$Notes = New-Object System.Collections.ArrayList

function Escape-Json([string]$s) {
    if ($null -eq $s) { return "" }
    return $s.Replace('\\', '\\\\').Replace('"', '\\"').Replace("\`r", "").Replace("\`n", "\\n").Replace("\`t", "\\t")
}

function Get-UniqueFilePath([string]$folder, [string]$fileName) {
    $safe = [System.IO.Path]::GetFileName($fileName)
    foreach ($ch in [System.IO.Path]::GetInvalidFileNameChars()) {
        $safe = $safe.Replace($ch, '_')
    }
    if ([string]::IsNullOrWhiteSpace($safe)) { $safe = "iphone_file_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
    $base = [System.IO.Path]::GetFileNameWithoutExtension($safe)
    $ext = [System.IO.Path]::GetExtension($safe)
    $candidate = Join-Path $folder $safe
    $i = 1
    while (Test-Path $candidate) {
        $candidate = Join-Path $folder ("$base ($i)$ext")
        $i++
    }
    return $candidate
}

function Send-HttpBytes($stream, [int]$statusCode, [string]$statusText, [string]$contentType, [byte[]]$bodyBytes) {
    $header = "HTTP/1.1 $statusCode $statusText\`r\`nContent-Type: $contentType\`r\`nContent-Length: $($bodyBytes.Length)\`r\`nCache-Control: no-store\`r\`nConnection: close\`r\`n\`r\`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($bodyBytes.Length -gt 0) {
        $stream.Write($bodyBytes, 0, $bodyBytes.Length)
    }
    $stream.Flush()
}

function Send-HttpText($stream, [int]$statusCode, [string]$statusText, [string]$contentType, [string]$text) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($text)
    Send-HttpBytes $stream $statusCode $statusText $contentType $bytes
}

$MobileHtml = @'
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <title>AirBridge PC — Send from iPhone</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; margin: 0; padding: 16px 16px 104px; background: #F4F6F9; color: #0F172A; }
    .wrap { max-width: 520px; margin: 0 auto; }
    .card { background: #fff; border: 1px solid #E2E8F0; border-radius: 16px; padding: 20px; margin-bottom: 16px; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    .sub { font-size: 13px; color: #475569; margin: 0; line-height: 1.5; }
    .tabs { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; background: #E2E8F0; padding: 4px; border-radius: 12px; margin-bottom: 16px; }
    .tab { border: 0; background: transparent; padding: 11px 6px; border-radius: 9px; font-size: 13px; font-weight: 600; color: #475569; cursor: pointer; }
    .tab.active { background: #fff; color: #0F172A; }
    .list { divide-y: 1px solid #E2E8F0; }
    .row { padding: 12px 0; border-top: 1px solid #E2E8F0; }
    .row:first-child { border-top: 0; }
    .row-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; font-size: 14px; font-weight: 500; }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .status { font-size: 12px; color: #475569; font-variant-numeric: tabular-nums; flex-shrink: 0; }
    .dl-btn { display: inline-block; background: #0067C0; color: #fff; text-decoration: none; font-size: 12px; font-weight: 600; padding: 8px 12px; border-radius: 8px; flex-shrink: 0; }
    .bar { height: 6px; background: #E2E8F0; border-radius: 99px; margin-top: 8px; overflow: hidden; }
    .fill { height: 100%; background: #0067C0; width: 0%; transition: width 0.1s; }
    .bottom { position: fixed; left: 0; right: 0; bottom: 0; padding: 14px 16px; background: linear-gradient(to top, #F4F6F9 75%, rgba(244,246,249,0)); }
    .btn { display: block; width: 100%; max-width: 520px; margin: 0 auto; background: #0067C0; color: #fff; font-weight: 600; padding: 15px; border-radius: 12px; border: 0; font-size: 15px; cursor: pointer; }
    textarea { width: 100%; padding: 12px; border: 1px solid #CBD5E1; border-radius: 12px; font-size: 14px; font-family: inherit; margin-bottom: 10px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>AirBridge iPhone</h1>
      <p class="sub">Connected over local Wi-Fi. Send files to your PC or download files shared from Windows.</p>
    </div>

    <div class="tabs">
      <button class="tab active" id="tab-files" onclick="switchTab('files')">Send to PC</button>
      <button class="tab" id="tab-inbox" onclick="switchTab('inbox')">From PC</button>
      <button class="tab" id="tab-notes" onclick="switchTab('notes')">Notes</button>
    </div>

    <div id="panel-files" class="card">
      <div id="empty" class="sub" style="text-align:center;padding:20px 0;">Tap the button below to select photos, videos, or documents from your iPhone.</div>
      <div id="list" class="list"></div>
    </div>

    <div id="panel-inbox" class="card" style="display:none;">
      <div id="inbox-list"></div>
    </div>

    <div id="panel-notes" class="card" style="display:none;">
      <textarea id="note-box" rows="4" placeholder="Paste a URL, code, or note to send to your Windows PC..."></textarea>
      <button class="btn" onclick="sendNote()">Send Note to PC</button>
      <div id="note-status" class="sub" style="margin-top:8px;"></div>
    </div>
  </div>

  <div class="bottom" id="bottom-bar">
    <input id="picker" type="file" multiple style="display:none" />
    <button class="btn" onclick="document.getElementById('picker').click()">Select Photos, Videos, or Files</button>
  </div>

  <script>
    function switchTab(t) {
      document.getElementById('tab-files').className = 'tab' + (t === 'files' ? ' active' : '');
      document.getElementById('tab-inbox').className = 'tab' + (t === 'inbox' ? ' active' : '');
      document.getElementById('tab-notes').className = 'tab' + (t === 'notes' ? ' active' : '');
      document.getElementById('panel-files').style.display = t === 'files' ? 'block' : 'none';
      document.getElementById('bottom-bar').style.display = t === 'files' ? 'block' : 'none';
      document.getElementById('panel-inbox').style.display = t === 'inbox' ? 'block' : 'none';
      document.getElementById('panel-notes').style.display = t === 'notes' ? 'block' : 'none';
    }

    function fmt(b) {
      if (!b) return '0 B';
      var u = ['B','KB','MB','GB'], i = Math.min(Math.floor(Math.log(b)/Math.log(1024)), 3);
      return (b/Math.pow(1024,i)).toFixed(i === 0 ? 0 : 1) + ' ' + u[i];
    }

    var picker = document.getElementById('picker');
    var list = document.getElementById('list');
    var empty = document.getElementById('empty');

    picker.addEventListener('change', async function() {
      var files = Array.from(picker.files || []);
      picker.value = '';
      if (!files.length) return;
      empty.style.display = 'none';
      for (var i = 0; i < files.length; i++) {
        await uploadFile(files[i]);
      }
    });

    function uploadFile(file) {
      return new Promise(function(resolve) {
        var row = document.createElement('div');
        row.className = 'row';
        row.innerHTML = '<div class="row-top"><span class="name"></span><span class="status">0%</span></div><div class="bar"><div class="fill"></div></div>';
        row.querySelector('.name').textContent = file.name + ' (' + fmt(file.size) + ')';
        list.prepend(row);
        var statusEl = row.querySelector('.status');
        var fillEl = row.querySelector('.fill');

        var xhr = new XMLHttpRequest();
        xhr.open('POST', '/upload?name=' + encodeURIComponent(file.name), true);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        xhr.upload.onprogress = function(ev) {
          if (ev.lengthComputable) {
            var pct = Math.round((ev.loaded / ev.total) * 100);
            statusEl.textContent = pct + '%';
            fillEl.style.width = pct + '%';
          }
        };
        xhr.onload = function() {
          if (xhr.status >= 200 && xhr.status < 300) {
            statusEl.textContent = 'Saved to PC';
            statusEl.style.color = '#16A34A';
            fillEl.style.width = '100%';
          } else {
            statusEl.textContent = 'Failed';
            statusEl.style.color = '#DC2626';
          }
          resolve();
        };
        xhr.onerror = function() {
          statusEl.textContent = 'Network Error';
          statusEl.style.color = '#DC2626';
          resolve();
        };
        xhr.send(file);
      });
    }

    async function sendNote() {
      var box = document.getElementById('note-box');
      var st = document.getElementById('note-status');
      var txt = box.value.trim();
      if (!txt) return;
      var res = await fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: txt })
      });
      if (res.ok) {
        box.value = '';
        st.textContent = 'Sent to Windows PC.';
      } else {
        st.textContent = 'Failed to send.';
      }
    }

    async function refreshInbox() {
      try {
        var res = await fetch('/api/outbox');
        var data = await res.json();
        var inbox = document.getElementById('inbox-list');
        var tab = document.getElementById('tab-inbox');
        tab.textContent = data.files.length ? ('From PC (' + data.files.length + ')') : 'From PC';
        if (!data.files.length) {
          inbox.innerHTML = '<div class="sub" style="text-align:center;padding:20px 0;">No files sent from your Windows PC yet.</div>';
          return;
        }
        inbox.innerHTML = '';
        data.files.forEach(function(f) {
          var r = document.createElement('div');
          r.className = 'row';
          var top = document.createElement('div');
          top.className = 'row-top';
          var info = document.createElement('div');
          info.style.minWidth = '0';
          var nm = document.createElement('div');
          nm.className = 'name';
          nm.textContent = f.name;
          var meta = document.createElement('div');
          meta.className = 'status';
          meta.textContent = fmt(f.size) + ' · ' + f.time;
          info.appendChild(nm);
          info.appendChild(meta);
          var dl = document.createElement('a');
          dl.className = 'dl-btn';
          dl.textContent = 'Download';
          dl.href = '/download?name=' + encodeURIComponent(f.name);
          dl.setAttribute('download', f.name);
          top.appendChild(info);
          top.appendChild(dl);
          r.appendChild(top);
          inbox.appendChild(r);
        });
      } catch (e) {}
    }

    refreshInbox();
    setInterval(refreshInbox, 1500);
  </script>
</body>
</html>
'@

$PcHtml = @'
<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>AirBridge PC — Local Windows Receiver</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", -apple-system, sans-serif; margin: 0; padding: 32px; background: #F4F6F9; color: #0F172A; }
    .wrap { max-width: 1040px; margin: 0 auto; display: grid; grid-template-columns: 340px 1fr; gap: 24px; align-items: start; }
    @media (max-width: 820px) { .wrap { grid-template-columns: 1fr; } }
    .card { background: #fff; border: 1px solid #E2E8F0; border-radius: 14px; overflow: hidden; }
    .pad { padding: 24px; }
    .sep { border-top: 1px solid #E2E8F0; padding: 20px 24px; }
    h1 { margin: 0 0 4px; font-size: 20px; }
    h2 { margin: 0; font-size: 16px; }
    .muted { color: #475569; font-size: 13px; line-height: 1.5; margin: 0; }
    .qr-box { display: flex; justify-content: center; margin: 20px 0 14px; }
    .qr-box canvas { border: 1px solid #E2E8F0; border-radius: 10px; padding: 8px; background: #fff; }
    .url-box { font-family: Consolas, monospace; font-size: 13px; background: #EFF6FF; color: #0067C0; padding: 10px 12px; border-radius: 8px; word-break: break-all; text-align: center; }
    .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; background: #0067C0; color: #fff; border: 0; border-radius: 8px; padding: 10px 16px; font-size: 13px; font-weight: 600; cursor: pointer; width: 100%; }
    .btn:hover { background: #005A9E; }
    .head { padding: 18px 24px; border-bottom: 1px solid #E2E8F0; display: flex; justify-content: space-between; align-items: center; }
    .row { padding: 14px 24px; border-top: 1px solid #E2E8F0; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .row:first-child { border-top: 0; }
    .fname { font-size: 14px; font-weight: 600; word-break: break-all; }
    .meta { font-size: 12px; color: #64748B; font-family: Consolas, monospace; margin-top: 2px; }
    .empty { padding: 48px 24px; text-align: center; color: #64748B; font-size: 13px; }
    .copy-btn { border: 1px solid #CBD5E1; background: #F8FAFC; color: #0F172A; border-radius: 6px; padding: 6px 10px; font-size: 12px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="pad">
        <h1>AirBridge PC</h1>
        <p class="muted">Running locally on Windows. Scan with your iPhone Camera (same Wi-Fi):</p>
        <div class="qr-box"><canvas id="qr" width="180" height="180"></canvas></div>
        <div class="url-box" id="local-url">{{LOCAL_URL}}</div>
      </div>
      <div class="sep">
        <p class="muted" style="margin-bottom:10px;">Saving files directly to:<br><strong style="color:#0F172A;">{{SAVE_FOLDER}}</strong></p>
        <button class="btn" onclick="openFolder()">Open Save Folder in Explorer</button>
      </div>
      <div class="sep" id="notes-wrap" style="display:none;">
        <h2 style="margin-bottom:10px;">Notes from iPhone</h2>
        <div id="notes-list"></div>
      </div>
    </div>

    <div style="display:flex;flex-direction:column;gap:24px;">
      <div class="card">
        <div class="head">
          <div>
            <h2>Send Files from PC to iPhone</h2>
            <p class="muted">Pick files on Windows to download them in iPhone Safari under <strong>From PC</strong>.</p>
          </div>
          <div>
            <input id="pc-picker" type="file" multiple style="display:none" />
            <button class="btn" style="width:auto;" onclick="document.getElementById('pc-picker').click()">Select Files to Send</button>
          </div>
        </div>
        <div id="outbox-list"></div>
      </div>

      <div class="card">
        <div class="head">
          <div>
            <h2>Received Files from iPhone</h2>
            <p class="muted" id="count-label">Checking folder...</p>
          </div>
        </div>
        <div id="files-list"></div>
      </div>
    </div>
  </div>

  <script src="/qrcode.js"></script>
  <script>
    var url = document.getElementById('local-url').textContent;
    if (window.QRCode && window.QRCode.toCanvas) {
      window.QRCode.toCanvas(document.getElementById('qr'), url, { width: 180, margin: 1 });
    }

    function fmt(b) {
      if (!b) return '0 B';
      var u = ['B','KB','MB','GB'], i = Math.min(Math.floor(Math.log(b)/Math.log(1024)), 3);
      return (b/Math.pow(1024,i)).toFixed(i === 0 ? 0 : 1) + ' ' + u[i];
    }

    async function openFolder() {
      await fetch('/api/open-folder', { method: 'POST' });
    }

    var pcPicker = document.getElementById('pc-picker');
    pcPicker.addEventListener('change', async function() {
      var files = Array.from(pcPicker.files || []);
      pcPicker.value = '';
      for (var i = 0; i < files.length; i++) {
        await fetch('/pc-upload?name=' + encodeURIComponent(files[i].name), {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: files[i]
        });
      }
      refresh();
    });

    async function refresh() {
      try {
        var res = await fetch('/api/files');
        var data = await res.json();
        var list = document.getElementById('files-list');
        document.getElementById('count-label').textContent = data.files.length + ' file(s) in Downloads\\\\AirBridge Transfers';
        if (data.files.length === 0) {
          list.innerHTML = '<div class="empty">Waiting for files from your iPhone. Scan the QR code on the left to begin.</div>';
        } else {
          list.innerHTML = data.files.map(function(f) {
            return '<div class="row"><div><div class="fname"></div><div class="meta">' + fmt(f.size) + ' · ' + f.time + '</div></div><span style="font-size:12px;color:#16A34A;font-weight:600;">Saved</span></div>';
          }).join('');
          var names = list.querySelectorAll('.fname');
          for (var i = 0; i < data.files.length; i++) {
            names[i].textContent = data.files[i].name;
          }
        }

        var outList = document.getElementById('outbox-list');
        if (!data.outbox || data.outbox.length === 0) {
          outList.innerHTML = '<div class="empty" style="padding:28px 24px;">No files shared to your iPhone yet.</div>';
        } else {
          outList.innerHTML = data.outbox.map(function(f) {
            return '<div class="row"><div><div class="fname out-name"></div><div class="meta">' + fmt(f.size) + ' · ' + f.time + '</div></div><span style="font-size:12px;color:#0067C0;font-weight:600;">Ready on iPhone</span></div>';
          }).join('');
          var outNames = outList.querySelectorAll('.out-name');
          for (var j = 0; j < data.outbox.length; j++) {
            outNames[j].textContent = data.outbox[j].name;
          }
        }

        var nw = document.getElementById('notes-wrap');
        var nl = document.getElementById('notes-list');
        if (data.notes && data.notes.length > 0) {
          nw.style.display = 'block';
          nl.innerHTML = '';
          data.notes.forEach(function(n) {
            var d = document.createElement('div');
            d.style.cssText = 'padding:8px 0;border-top:1px solid #E2E8F0;font-size:13px;';
            var p = document.createElement('div');
            p.textContent = n;
            p.style.wordBreak = 'break-word';
            var b = document.createElement('button');
            b.className = 'copy-btn';
            b.textContent = 'Copy';
            b.style.marginTop = '6px';
            b.onclick = function() { navigator.clipboard.writeText(n); b.textContent = 'Copied'; };
            d.appendChild(p);
            d.appendChild(b);
            nl.appendChild(d);
          });
        }
      } catch (e) {}
    }

    refresh();
    setInterval(refresh, 1500);
  </script>
</body>
</html>
'@

$PcHtmlRendered = $PcHtml.Replace("{{LOCAL_URL}}", $LocalUrl).Replace("{{SAVE_FOLDER}}", $SaveFolder)

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  AirBridge PC — Local Windows Receiver Running" -ForegroundColor White
Write-Host "  PC Dashboard : $PcUrl" -ForegroundColor White
Write-Host "  iPhone URL   : $LocalUrl" -ForegroundColor Cyan
Write-Host "  Save Folder  : $SaveFolder" -ForegroundColor Green
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Keep this window open while transferring. Press Ctrl+C to stop." -ForegroundColor Gray

# Open in Microsoft Edge App Mode (standalone Windows window) if available, else default browser
$EdgePaths = @(
    "$env:ProgramFiles (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe",
    "$env:LOCALAPPDATA\\Microsoft\\Edge\\Application\\msedge.exe"
)
$EdgeExe = $EdgePaths | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($EdgeExe) {
    Start-Process -FilePath $EdgeExe -ArgumentList "--app=$PcUrl"
} else {
    Start-Process $PcUrl
}

try {
    while ($true) {
        $Client = $Listener.AcceptTcpClient()
        try {
            $Stream = $Client.GetStream()
            $Stream.ReadTimeout = 300000

            $Mem = New-Object System.IO.MemoryStream
            $Buf = New-Object byte[] 8192
            $HeaderEnd = -1

            while ($HeaderEnd -lt 0) {
                $Read = $Stream.Read($Buf, 0, $Buf.Length)
                if ($Read -le 0) { break }
                $Mem.Write($Buf, 0, $Read)
                $Arr = $Mem.ToArray()
                for ($idx = 0; $idx -le $Arr.Length - 4; $idx++) {
                    if ($Arr[$idx] -eq 13 -and $Arr[$idx + 1] -eq 10 -and $Arr[$idx + 2] -eq 13 -and $Arr[$idx + 3] -eq 10) {
                        $HeaderEnd = $idx
                        break
                    }
                }
                if ($Mem.Length -gt 65536 -and $HeaderEnd -lt 0) { break }
            }

            if ($HeaderEnd -lt 0) {
                $Client.Close()
                continue
            }

            $AllBytes = $Mem.ToArray()
            $HeaderText = [System.Text.Encoding]::ASCII.GetString($AllBytes, 0, $HeaderEnd)
            $Lines = $HeaderText -split "\`r\`n"
            $ReqParts = $Lines[0].Split(" ")
            $Method = $ReqParts[0].ToUpper()
            $RawUrl = if ($ReqParts.Length -gt 1) { $ReqParts[1] } else { "/" }

            $ContentLength = 0L
            foreach ($line in $Lines) {
                if ($line -match "^Content-Length:\s*(\d+)") {
                    $ContentLength = [long]$Matches[1]
                }
            }

            $UrlParts = $RawUrl.Split("?", 2)
            $PathOnly = $UrlParts[0]
            $QueryString = if ($UrlParts.Length -gt 1) { $UrlParts[1] } else { "" }

            $BodyStart = $HeaderEnd + 4
            $InitialBodyLen = $AllBytes.Length - $BodyStart

            if ($Method -eq "GET" -and $PathOnly -eq "/pc") {
                Send-HttpText $Stream 200 "OK" "text/html; charset=utf-8" $PcHtmlRendered
            }
            elseif ($Method -eq "GET" -and $PathOnly -eq "/") {
                Send-HttpText $Stream 200 "OK" "text/html; charset=utf-8" $MobileHtml
            }
            elseif ($Method -eq "GET" -and $PathOnly -eq "/qrcode.js") {
                if (Test-Path $QrScriptPath) {
                    $QrBytes = [System.IO.File]::ReadAllBytes($QrScriptPath)
                    Send-HttpBytes $Stream 200 "OK" "application/javascript; charset=utf-8" $QrBytes
                } else {
                    Send-HttpText $Stream 200 "OK" "application/javascript" "window.QRCode={};"
                }
            }
            elseif ($Method -eq "GET" -and $PathOnly -eq "/api/files") {
                $Files = Get-ChildItem -Path $SaveFolder -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
                $FileJsonItems = @()
                foreach ($f in $Files) {
                    $t = $f.LastWriteTime.ToString("HH:mm:ss")
                    $FileJsonItems += ('{"name":"' + (Escape-Json $f.Name) + '","size":' + $f.Length + ',"time":"' + $t + '"}')
                }
                $OutFiles = Get-ChildItem -Path $OutboxFolder -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
                $OutJsonItems = @()
                foreach ($of in $OutFiles) {
                    $ot = $of.LastWriteTime.ToString("HH:mm:ss")
                    $OutJsonItems += ('{"name":"' + (Escape-Json $of.Name) + '","size":' + $of.Length + ',"time":"' + $ot + '"}')
                }
                $NoteJsonItems = @()
                foreach ($n in $Notes) {
                    $NoteJsonItems += ('"' + (Escape-Json $n) + '"')
                }
                $Json = '{"files":[' + ($FileJsonItems -join ',') + '],"outbox":[' + ($OutJsonItems -join ',') + '],"notes":[' + ($NoteJsonItems -join ',') + ']}'
                Send-HttpText $Stream 200 "OK" "application/json; charset=utf-8" $Json
            }
            elseif ($Method -eq "GET" -and $PathOnly -eq "/api/outbox") {
                $OutFiles = Get-ChildItem -Path $OutboxFolder -File -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending
                $OutJsonItems = @()
                foreach ($of in $OutFiles) {
                    $ot = $of.LastWriteTime.ToString("HH:mm:ss")
                    $OutJsonItems += ('{"name":"' + (Escape-Json $of.Name) + '","size":' + $of.Length + ',"time":"' + $ot + '"}')
                }
                $Json = '{"files":[' + ($OutJsonItems -join ',') + ']}'
                Send-HttpText $Stream 200 "OK" "application/json; charset=utf-8" $Json
            }
            elseif ($Method -eq "GET" -and $PathOnly -eq "/download") {
                $ReqName = ""
                if ($QueryString -match "(?:^|&)name=([^&]+)") {
                    $ReqName = [System.IO.Path]::GetFileName([System.Uri]::UnescapeDataString($Matches[1].Replace("+", " ")))
                }
                $FilePath = if ($ReqName) { Join-Path $OutboxFolder $ReqName } else { "" }
                if (-not $FilePath -or -not (Test-Path $FilePath -PathType Leaf)) {
                    Send-HttpText $Stream 404 "Not Found" "text/plain" "File not found"
                } else {
                    $Info = Get-Item $FilePath
                    $Header = "HTTP/1.1 200 OK\`r\`nContent-Type: application/octet-stream\`r\`nContent-Disposition: attachment; filename=\`"$($Info.Name)\`"\`r\`nContent-Length: $($Info.Length)\`r\`nConnection: close\`r\`n\`r\`n"
                    $HdrBytes = [System.Text.Encoding]::ASCII.GetBytes($Header)
                    $Stream.Write($HdrBytes, 0, $HdrBytes.Length)
                    $ReadFs = [System.IO.File]::OpenRead($FilePath)
                    try {
                        $OutBuf = New-Object byte[] 65536
                        while (($ReadN = $ReadFs.Read($OutBuf, 0, $OutBuf.Length)) -gt 0) {
                            $Stream.Write($OutBuf, 0, $ReadN)
                        }
                        $Stream.Flush()
                    } finally {
                        $ReadFs.Close()
                    }
                }
            }
            elseif ($Method -eq "POST" -and $PathOnly -eq "/api/open-folder") {
                Start-Process explorer.exe -ArgumentList $SaveFolder
                Send-HttpText $Stream 200 "OK" "application/json" '{"ok":true}'
            }
            elseif ($Method -eq "POST" -and $PathOnly -eq "/api/notes") {
                $BodyMem = New-Object System.IO.MemoryStream
                if ($InitialBodyLen -gt 0) {
                    $BodyMem.Write($AllBytes, $BodyStart, $InitialBodyLen)
                }
                while ($BodyMem.Length -lt $ContentLength) {
                    $Chunk = New-Object byte[] 8192
                    $N = $Stream.Read($Chunk, 0, [int][Math]::Min($Chunk.Length, $ContentLength - $BodyMem.Length))
                    if ($N -le 0) { break }
                    $BodyMem.Write($Chunk, 0, $N)
                }
                $BodyStr = [System.Text.Encoding]::UTF8.GetString($BodyMem.ToArray())
                try {
                    $Parsed = $BodyStr | ConvertFrom-Json
                    if ($Parsed.text) {
                        $Notes.Insert(0, [string]$Parsed.text) | Out-Null
                    }
                } catch {}
                Send-HttpText $Stream 200 "OK" "application/json" '{"ok":true}'
            }
            elseif ($Method -eq "POST" -and ($PathOnly -eq "/upload" -or $PathOnly -eq "/pc-upload")) {
                $DestDir = if ($PathOnly -eq "/pc-upload") { $OutboxFolder } else { $SaveFolder }
                $FileName = "file_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
                if ($QueryString -match "(?:^|&)name=([^&]+)") {
                    $FileName = [System.Uri]::UnescapeDataString($Matches[1].Replace("+", " "))
                }
                $TargetPath = Get-UniqueFilePath $DestDir $FileName
                $Fs = [System.IO.File]::Create($TargetPath)
                $BytesWritten = 0L
                try {
                    if ($InitialBodyLen -gt 0) {
                        $ToWrite = [int][Math]::Min($InitialBodyLen, $ContentLength)
                        $Fs.Write($AllBytes, $BodyStart, $ToWrite)
                        $BytesWritten += $ToWrite
                    }
                    $ChunkBuf = New-Object byte[] 65536
                    while ($BytesWritten -lt $ContentLength) {
                        $Remaining = $ContentLength - $BytesWritten
                        $Want = [int][Math]::Min($ChunkBuf.Length, $Remaining)
                        $N = $Stream.Read($ChunkBuf, 0, $Want)
                        if ($N -le 0) { break }
                        $Fs.Write($ChunkBuf, 0, $N)
                        $BytesWritten += $N
                    }
                } finally {
                    $Fs.Close()
                }
                Write-Host "[Saved] $TargetPath ($BytesWritten bytes)" -ForegroundColor Green
                Send-HttpText $Stream 200 "OK" "application/json" '{"ok":true}'
            }
            else {
                Send-HttpText $Stream 404 "Not Found" "text/plain" "Not Found"
            }
        } catch {
            # Continue listening on client error
        } finally {
            $Client.Close()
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

  app.get('/api/network-info', (_req, res) => {
    res.json({ lanIps: getLocalLanIps(), port: PORT });
  });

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
    const senderRole: DeviceRole = req.headers['x-sender-role'] === 'pc' ? 'pc' : 'phone';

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
      senderRole,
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

  // Downloadable Windows Native Local-LAN Companion Bundle (.zip with native AirBridgePC.exe builder + .ps1 fallback)
  app.get('/api/windows-companion.zip', async (_req, res) => {
    const zip = new JSZip();
    const batLauncher = `@echo off
title AirBridge PC — Local Windows Receiver
echo Starting AirBridge Local Wi-Fi Receiver...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge-Local-Receiver.ps1"
if errorlevel 1 pause
`;
    const readmeText = `AirBridge PC — Windows Setup Wizard & Local-Wi-Fi Transfer Suite
================================================================

OPTION A (Recommended): Full Windows Setup Wizard (Setup-AirBridgePC.bat)
-------------------------------------------------------------------------
1. Extract this entire folder anywhere on your Windows 10 or Windows 11 PC.
   (Keep all extracted files together in the same folder.)
2. Double-click "Setup-AirBridgePC.bat".
   - Opens the AirBridge PC Setup Wizard GUI.
   - Installs "AirBridgePC.exe" into %LOCALAPPDATA%\\Programs\\AirBridgePC
     (customizable install path, no Admin elevation required).
   - Creates Start Menu & Desktop shortcuts plus "Uninstall-AirBridgePC.bat".
3. Scan the QR code inside AirBridgePC.exe with your iPhone Camera (or the
   SwiftUI AirBridge iOS app) on the same Wi-Fi network:
   - iPhone -> PC: Tap "Photos & Videos" or "Files & Docs" on your iPhone
     to save directly into %USERPROFILE%\\Downloads\\AirBridge Transfers.
   - PC -> iPhone: Drag & drop files onto AirBridgePC.exe or click
     "Send Files to iPhone", then open the "From PC" tab on your iPhone.

OPTION B: Portable Launch (No Install)
--------------------------------------
- Double-click "Launch-AirBridgePC-App.bat" to run AirBridgePC.exe directly
  from the extracted folder, or double-click "Start-AirBridge.bat" to run the
  PowerShell browser-based receiver (AirBridge-Local-Receiver.ps1).

Note: If Windows Defender Firewall prompts on first launch, allow Private Networks
so your iPhone can reach your PC over local Wi-Fi.
`;

    const winAppDir = path.resolve(process.cwd(), 'windows-app');
    const setupBat = path.join(winAppDir, 'Setup-AirBridgePC.bat');
    const setupCs = path.join(winAppDir, 'AirBridgeSetup.cs');
    const launchAppBat = path.join(winAppDir, 'Launch-AirBridgePC-App.bat');
    const winAppCs = path.join(winAppDir, 'AirBridgePC.cs');
    if (fs.existsSync(setupBat)) {
      zip.file('Setup-AirBridgePC.bat', fs.readFileSync(setupBat));
    }
    if (fs.existsSync(setupCs)) {
      zip.file('AirBridgeSetup.cs', fs.readFileSync(setupCs));
    }
    if (fs.existsSync(launchAppBat)) {
      zip.file('Launch-AirBridgePC-App.bat', fs.readFileSync(launchAppBat));
    }
    if (fs.existsSync(winAppCs)) {
      zip.file('AirBridgePC.cs', fs.readFileSync(winAppCs));
    }

    zip.file('Start-AirBridge.bat', batLauncher);
    zip.file('AirBridge-Local-Receiver.ps1', generatePowerShellCompanion());
    const qrPath = path.resolve(process.cwd(), 'public', 'downloads', 'qrcode.min.js');
    if (fs.existsSync(qrPath)) {
      zip.file('qrcode.min.js', fs.readFileSync(qrPath));
    }
    zip.file('README.txt', readmeText);

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="AirBridge-Windows-Receiver.zip"');
    res.send(buffer);
  });

  // Downloadable Native iOS SwiftUI Companion Project (.zip)
  app.get('/api/ios-swiftui-app.zip', async (_req, res) => {
    const iosRoot = path.resolve(process.cwd(), 'ios-app', 'AirBridgeiOS');
    if (!fs.existsSync(iosRoot)) {
      res.status(404).json({ error: 'SwiftUI iOS source directory not found.' });
      return;
    }

    const zip = new JSZip();
    const appendDir = (dir: string, zipPrefix: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const rel = `${zipPrefix}/${entry.name}`;
        if (entry.isDirectory()) {
          appendDir(full, rel);
        } else if (entry.isFile()) {
          zip.file(rel, fs.readFileSync(full));
        }
      }
    };
    appendDir(iosRoot, 'AirBridgeiOS');

    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="AirBridge-iPhone-SwiftUI.zip"');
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
