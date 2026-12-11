import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppWindow,
  Archive,
  Check,
  Clipboard,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File as FileIcon,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  Library,
  Monitor,
  Moon,
  Music,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { usePairingSession } from '../hooks/usePairingSession';
import type { FileTransferItem } from '../types/transfer';
import {
  formatBytes,
  formatTime,
  getFileCategory,
  getFriendlyDeviceName,
  isPreviewableImage,
} from '../utils/format';
import { QrCodeBox } from './QrCodeBox';
import { FilePreviewModal } from './FilePreviewModal';
import { IphoneSenderView } from './IphoneSenderView';
import { WindowsAppInstallerView } from './WindowsAppInstallerView';

type NavSection = 'receive' | 'iphone-preview' | 'library' | 'clipboard' | 'windows-app';
type LibraryFilter = 'all' | 'image' | 'video' | 'document' | 'other';

interface WindowsReceiverViewProps {
  code: string;
  onRegenerateCode: () => void;
  onOpenIphoneMode: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function WindowsReceiverView({
  code,
  onRegenerateCode,
  onOpenIphoneMode,
  isDark,
  onToggleTheme,
}: WindowsReceiverViewProps) {
  const [activeNav, setActiveNav] = useState<NavSection>('windows-app');
  const [copiedCode, setCopiedCode] = useState(false);
  const [previewFile, setPreviewFile] = useState<FileTransferItem | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<LibraryFilter>('all');
  const [noteDraft, setNoteDraft] = useState('');
  const [copiedNoteId, setCopiedNoteId] = useState<string | null>(null);
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const pcFileInputRef = useRef<HTMLInputElement | null>(null);

  const {
    socketStatus,
    devices,
    transfers,
    notes,
    directoryHandle,
    autoSaveEnabled,
    setAutoSaveEnabled,
    saveNotice,
    chooseWindowsFolder,
    clearWindowsFolder,
    sendNote,
    triggerDownloadFile,
    removeTransfer,
  } = usePairingSession({
    code,
    role: 'pc',
    enabled: /^\d{6}$/.test(code),
  });

  const [lanIps, setLanIps] = useState<string[]>([]);
  const [selectedLanIp, setSelectedLanIp] = useState<string>('');
  const [serverPort, setServerPort] = useState<number>(3000);

  const isLocalHostOrigin =
    window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';

  useEffect(() => {
    if (!isLocalHostOrigin) return;
    let cancelled = false;
    void fetch('/api/network-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { lanIps?: string[]; port?: number } | null) => {
        if (cancelled || !data?.lanIps?.length) return;
        setLanIps(data.lanIps);
        setSelectedLanIp(data.lanIps[0]);
        if (data.port) setServerPort(data.port);
      })
      .catch(() => {
        // Ignore
      });
    return () => {
      cancelled = true;
    };
  }, [isLocalHostOrigin]);

  const connectedPhones = devices.filter((d) => d.role === 'phone');
  const pairOrigin =
    isLocalHostOrigin && selectedLanIp
      ? `${window.location.protocol}//${selectedLanIp}:${window.location.port || serverPort}`
      : window.location.origin;
  const pairUrl = `${pairOrigin}/?pair=${code}`;

  const totalBytesReceived = useMemo(
    () => transfers.reduce((acc, t) => acc + (t.status === 'ready' || t.status === 'saved' ? t.size : t.bytesReceived), 0),
    [transfers]
  );

  const readyCount = useMemo(
    () => transfers.filter((t) => t.status === 'ready' || t.status === 'saved').length,
    [transfers]
  );

  const filteredLibrary = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transfers.filter((t) => {
      if (q && !t.name.toLowerCase().includes(q)) return false;
      if (categoryFilter === 'all') return true;
      const cat = getFileCategory(t.mimeType, t.name);
      if (categoryFilter === 'other') return cat === 'audio' || cat === 'archive' || cat === 'other';
      return cat === categoryFilter;
    });
  }, [transfers, searchQuery, categoryFilter]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Ignore
    }
  };

  const uploadSinglePcFile = (file: File) => {
    const fileId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `pc_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    return new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/sessions/${code}/upload`, true);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Id', fileId);
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-File-Size', String(file.size));
      xhr.setRequestHeader('X-File-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-Device-Name', getFriendlyDeviceName('pc'));
      xhr.setRequestHeader('X-Sender-Role', 'pc');
      xhr.onload = () => resolve();
      xhr.onerror = () => resolve();
      xhr.send(file);
    });
  };

  const handlePcFilesSelected = async (files: File[]) => {
    for (const file of files) {
      await uploadSinglePcFile(file);
    }
  };

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteDraft.trim()) return;
    if (sendNote(noteDraft)) {
      setNoteDraft('');
    }
  };

  const handleCopyNote = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedNoteId(id);
      window.setTimeout(() => setCopiedNoteId(null), 1600);
    } catch {
      // Ignore
    }
  };

  const renderFileThumb = (file: FileTransferItem) => {
    if (
      (file.status === 'ready' || file.status === 'saved') &&
      isPreviewableImage(file.mimeType, file.name)
    ) {
      return (
        <img
          src={`/api/sessions/${code}/files/${file.id}?inline=1`}
          alt={file.name}
          referrerPolicy="no-referrer"
          className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
        />
      );
    }

    const cat = getFileCategory(file.mimeType, file.name);
    const iconEl =
      cat === 'image' ? (
        <ImageIcon className="w-5 h-5 text-[#0067C0] dark:text-sky-400" />
      ) : cat === 'video' ? (
        <Video className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
      ) : cat === 'audio' ? (
        <Music className="w-5 h-5 text-amber-600 dark:text-amber-400" />
      ) : cat === 'document' ? (
        <FileText className="w-5 h-5 text-slate-700 dark:text-slate-300" />
      ) : cat === 'archive' ? (
        <Archive className="w-5 h-5 text-slate-700 dark:text-slate-300" />
      ) : (
        <FileIcon className="w-5 h-5 text-slate-600 dark:text-slate-400" />
      );

    return (
      <div className="w-11 h-11 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
        {iconEl}
      </div>
    );
  };

  const navItems: Array<{ id: NavSection; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'windows-app', label: 'Setup', icon: <AppWindow className="w-4 h-4" /> },
    { id: 'receive', label: 'Receive Files', icon: <Inbox className="w-4 h-4" /> },
    { id: 'iphone-preview', label: 'Live iPhone UI', icon: <Smartphone className="w-4 h-4" /> },
    {
      id: 'library',
      label: 'Received Library',
      icon: <Library className="w-4 h-4" />,
      count: transfers.length,
    },
    {
      id: 'clipboard',
      label: 'Clipboard Bridge',
      icon: <Clipboard className="w-4 h-4" />,
      count: notes.length,
    },
  ];

  const sectionLabel = navItems.find((n) => n.id === activeNav)?.label || 'Setup';

  return (
    <div className="min-h-screen flex bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100">
      {/* Left Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 z-20">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800">
          <div className="w-8 h-8 rounded-lg bg-[#0067C0] flex items-center justify-center text-white shrink-0">
            <Monitor className="w-4 h-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            AirBridge PC
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors min-h-[42px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0067C0]/10 text-[#0067C0] dark:bg-sky-500/15 dark:text-sky-400'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <div className="font-medium text-slate-900 dark:text-slate-200">
              {connectedPhones.length > 0
                ? `${connectedPhones.length} iPhone connected`
                : 'Waiting for iPhone'}
            </div>
            <div className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
              Code {code} · {socketStatus === 'connected' ? 'Relay ready' : 'Connecting'}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onToggleTheme}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[38px] whitespace-nowrap cursor-pointer"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={onOpenIphoneMode}
              title="Switch to iPhone Sender View"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[38px] whitespace-nowrap cursor-pointer"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Sender</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Desktop Viewport */}
      <div className="flex-1 md:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="sticky top-0 z-10 h-16 px-6 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="font-display font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap md:hidden">
              AirBridge PC
            </span>
            <span className="text-slate-400 md:hidden">/</span>
            <span className="hidden md:inline text-slate-500 dark:text-slate-400 whitespace-nowrap">
              AirBridge PC
            </span>
            <span className="hidden md:inline text-slate-400">/</span>
            <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
              {sectionLabel}
            </h1>
          </div>

          {/* Mobile Quick Nav Tabs */}
          <div className="flex md:hidden items-center gap-1 overflow-x-auto">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveNav(item.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === item.id
                    ? 'bg-[#0067C0] text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="hidden sm:flex items-center gap-3 shrink-0">
            {activeNav === 'library' && readyCount > 0 ? (
              <a
                href={`/api/sessions/${code}/archive.zip`}
                download={`AirBridge-iPhone-${code}.zip`}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
              >
                <Download className="w-4 h-4" />
                <span>Download All (.zip)</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => void chooseWindowsFolder()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{directoryHandle ? `Folder: ${directoryHandle.name}` : 'Choose Save Folder'}</span>
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto p-6">
          {activeNav === 'receive' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Pairing & Windows Folder */}
              <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="p-6 flex flex-col items-center text-center">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Pair Your iPhone
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">
                    Point your iPhone Camera at this QR code or enter the 6-digit code in Safari.
                  </p>

                  <QrCodeBox url={pairUrl} />

                  {isLocalHostOrigin && lanIps.length > 1 && (
                    <div className="mt-2 w-full">
                      <label htmlFor="lan-ip-select" className="sr-only">
                        Local Wi-Fi IP Address
                      </label>
                      <select
                        id="lan-ip-select"
                        value={selectedLanIp}
                        onChange={(e) => setSelectedLanIp(e.target.value)}
                        className="w-full text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-700 dark:text-slate-300"
                      >
                        {lanIps.map((ip) => (
                          <option key={ip} value={ip}>
                            Wi-Fi IP: {ip}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="w-full mt-5 pt-5 border-t border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                      6-digit pairing code
                    </div>
                    <div className="text-3xl font-mono font-semibold tracking-[0.18em] text-slate-900 dark:text-slate-100 tabular-nums">
                      {code.slice(0, 3)} {code.slice(3)}
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[36px] whitespace-nowrap cursor-pointer"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={onRegenerateCode}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[36px] whitespace-nowrap cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>New Code</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Windows Folder Destination Section */}
                <div className="px-6 py-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Windows Destination
                    </span>
                    {directoryHandle && (
                      <button
                        type="button"
                        onClick={clearWindowsFolder}
                        className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {directoryHandle
                      ? `Auto-saving directly into "${directoryHandle.name}" on this PC.`
                      : 'Choose a folder on Windows (such as Downloads or Pictures) to auto-save incoming iPhone files.'}
                  </p>

                  {directoryHandle && (
                    <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none pt-1">
                      <input
                        type="checkbox"
                        checked={autoSaveEnabled}
                        onChange={(e) => setAutoSaveEnabled(e.target.checked)}
                        className="rounded border-slate-300 text-[#0067C0] focus:ring-[#0067C0]"
                      />
                      <span>Auto-save incoming files immediately</span>
                    </label>
                  )}

                  <button
                    type="button"
                    onClick={() => void chooseWindowsFolder()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[40px] cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" />
                    <span>{directoryHandle ? 'Change Windows Folder' : 'Select Windows Folder'}</span>
                  </button>
                </div>

                {/* Connected iPhone Peers */}
                <div className="px-6 py-5 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                    Paired Devices
                  </div>
                  {connectedPhones.length === 0 ? (
                    <div className="text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
                      <p>No iPhone paired yet.</p>
                      <a
                        href={`/?pair=${code}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0067C0] dark:text-sky-400 hover:underline font-medium pt-1"
                      >
                        <span>Open iPhone Sender in new tab</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {connectedPhones.map((phone) => (
                        <li
                          key={phone.id}
                          className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                        >
                          <span className="flex items-center gap-2 font-medium truncate">
                            <Smartphone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span className="truncate">{phone.deviceName}</span>
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0">
                            {formatTime(phone.connectedAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {/* Right Column: Bidirectional Transfer Queue & Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(true);
                }}
                onDragLeave={() => setIsDraggingOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDraggingOver(false);
                  const dropped = Array.from(e.dataTransfer.files || []);
                  if (dropped.length) void handlePcFilesSelected(dropped);
                }}
                className={`lg:col-span-8 bg-white dark:bg-slate-900 border rounded-xl overflow-hidden transition-colors ${
                  isDraggingOver
                    ? 'border-[#0067C0] ring-2 ring-[#0067C0]/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      File Transfers
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                      {transfers.length} files · {formatBytes(totalBytesReceived)} transferred
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      ref={pcFileInputRef}
                      type="file"
                      multiple
                      onChange={(e) => {
                        const chosen = Array.from(e.target.files || []);
                        e.target.value = '';
                        if (chosen.length) void handlePcFilesSelected(chosen);
                      }}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => pcFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px] cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Send to iPhone</span>
                    </button>

                    {readyCount >= 2 && (
                      <a
                        href={`/api/sessions/${code}/archive.zip`}
                        download={`AirBridge-iPhone-${code}.zip`}
                        className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[38px]"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download All (.zip)</span>
                      </a>
                    )}
                  </div>
                </div>

                {saveNotice && (
                  <div className="px-6 py-3 bg-sky-50 dark:bg-sky-950/30 border-b border-sky-200 dark:border-sky-900/60 text-xs text-sky-900 dark:text-sky-200">
                    {saveNotice}
                  </div>
                )}

                {transfers.length === 0 ? (
                  <div className="px-6 py-16 text-center">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto mb-4">
                      <Inbox className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Send or receive files wirelessly
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 max-w-md mx-auto leading-relaxed">
                      Scan the QR code with your iPhone to send photos and videos to this PC, or drag and drop Windows files here to send them to your iPhone.
                    </p>
                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <button
                        type="button"
                        onClick={() => pcFileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors min-h-[40px] whitespace-nowrap cursor-pointer"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Send Files to iPhone</span>
                      </button>
                      <button
                        type="button"
                        onClick={onOpenIphoneMode}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors min-h-[40px] whitespace-nowrap cursor-pointer"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>Open iPhone View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveNav('windows-app')}
                        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:underline min-h-[40px] whitespace-nowrap cursor-pointer"
                      >
                        <AppWindow className="w-4 h-4" />
                        <span>Get Local Windows Receiver (.zip)</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {transfers.map((file) => {
                      const pct =
                        file.size > 0
                          ? Math.min(100, Math.round((file.bytesReceived / file.size) * 100))
                          : 0;
                      const isReady = file.status === 'ready' || file.status === 'saved';

                      return (
                        <div
                          key={file.id}
                          className="px-6 py-4 flex items-center gap-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          {renderFileThumb(file)}

                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {file.name}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5 flex flex-wrap items-center gap-x-2">
                              <span>{formatBytes(file.size)}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {file.senderRole === 'pc' ? 'Sent to iPhone' : `From ${file.senderName}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {file.status === 'uploading'
                                  ? `${file.senderRole === 'pc' ? 'Sending' : 'Receiving'} ${pct}%`
                                  : file.status === 'saved'
                                    ? 'Saved to PC'
                                    : file.status === 'error'
                                      ? file.errorMessage || 'Failed'
                                      : `Ready · ${formatTime(file.createdAt)}`}
                              </span>
                            </div>

                            {file.status === 'uploading' && (
                              <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#0067C0] transition-all duration-150"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            {isReady && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPreviewFile(file)}
                                  title="Preview file"
                                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                                >
                                  <Eye className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void triggerDownloadFile(file)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap min-h-[36px] cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{file.status === 'saved' ? 'Save Again' : 'Save'}</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => void removeTransfer(file.id)}
                              title="Remove from session"
                              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeNav === 'library' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                  {(
                    [
                      ['all', 'All Files'],
                      ['image', 'Photos'],
                      ['video', 'Videos'],
                      ['document', 'Documents'],
                      ['other', 'Other'],
                    ] as Array<[LibraryFilter, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCategoryFilter(val)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        categoryFilter === val
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter by filename..."
                    className="w-full h-9 pl-9 pr-3 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                  />
                </div>
              </div>

              {filteredLibrary.length === 0 ? (
                <div className="px-6 py-16 text-center">
                  <Library className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                    {transfers.length === 0 ? 'No files received yet' : 'No matching files'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {transfers.length === 0
                      ? 'Files transferred from your iPhone during this session appear here.'
                      : 'Try clearing your search filter.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-6">File Name</th>
                        <th className="py-3 px-4">Type</th>
                        <th className="py-3 px-4 text-right">Size</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-6 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                      {filteredLibrary.map((file) => (
                        <tr
                          key={file.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="py-3 px-6 max-w-xs">
                            <div className="flex items-center gap-3 min-w-0">
                              {renderFileThumb(file)}
                              <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                                {file.name}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 dark:text-slate-400 capitalize whitespace-nowrap">
                            {getFileCategory(file.mimeType, file.name)}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono tabular-nums text-right text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {formatBytes(file.size)}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            {file.status === 'saved'
                              ? 'Saved to PC'
                              : file.status === 'ready'
                                ? 'Ready'
                                : file.status === 'uploading'
                                  ? 'Receiving'
                                  : 'Error'}
                          </td>
                          <td className="py-3 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPreviewFile(file)}
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md cursor-pointer"
                              >
                                Preview
                              </button>
                              <button
                                type="button"
                                onClick={() => void triggerDownloadFile(file)}
                                className="px-2.5 py-1.5 text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:bg-[#0067C0]/10 rounded-md cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {activeNav === 'clipboard' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSendNote}
                className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4"
              >
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Share Clipboard Text or URL
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Send links, passwords, or notes instantly between your iPhone and Windows PC.
                  </p>
                </div>
                <textarea
                  rows={5}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Paste text or a URL to send to your paired iPhone..."
                  className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                />
                <button
                  type="submit"
                  disabled={!noteDraft.trim()}
                  className="w-full h-10 inline-flex items-center justify-center gap-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-45 rounded-lg transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send to Paired iPhone</span>
                </button>
              </form>

              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    Shared Notes & Links
                  </h2>
                  <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {notes.length} entries
                  </span>
                </div>

                {notes.length === 0 ? (
                  <div className="px-6 py-14 text-center">
                    <Clipboard className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      Clipboard history is empty
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                      Notes sent from your iPhone or PC appear here immediately.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {notes.map((n) => (
                      <div key={n.id} className="px-6 py-4 flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm text-slate-900 dark:text-slate-100 whitespace-pre-wrap break-words">
                            {n.text}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 font-mono tabular-nums">
                            {n.fromName} · {formatTime(n.createdAt)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopyNote(n.id, n.text)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {copiedNoteId === n.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedNoteId === n.id ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeNav === 'iphone-preview' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 flex justify-center">
                <div className="w-full max-w-[390px] h-[720px] rounded-[2.5rem] border-[6px] border-slate-900 dark:border-slate-700 bg-black overflow-hidden shadow-xl">
                  <IphoneSenderView
                    initialCode={code}
                    onSwitchToPc={() => setActiveNav('receive')}
                    embedded
                  />
                </div>
              </div>

              <div className="lg:col-span-7 space-y-5">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                        Interactive iPhone Companion
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                        Live SwiftUI-styled iPhone interface paired to session {code}. Files you send here appear on your Windows PC immediately.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => pcFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Send to iPhone</span>
                    </button>
                  </div>

                  <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-4 text-xs">
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Session Code</div>
                      <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {code}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Transferred</div>
                      <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {transfers.length} files
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 dark:text-slate-400">Shared Notes</div>
                      <div className="text-base font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                        {notes.length}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Recent Session Activity
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveNav('windows-app')}
                      className="text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Download Native Setup &amp; Xcode Project
                    </button>
                  </div>

                  {transfers.length === 0 ? (
                    <div className="px-6 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                      Try tapping Photos &amp; Videos or Files &amp; Docs inside the iPhone screen on the left, or click Send to iPhone above.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 dark:divide-slate-800">
                      {transfers.slice(0, 6).map((file) => (
                        <div key={file.id} className="px-6 py-3.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            {renderFileThumb(file)}
                            <div className="min-w-0">
                              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                                {file.name}
                              </div>
                              <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                {formatBytes(file.size)} · {file.senderRole === 'pc' ? 'PC -> iPhone' : 'iPhone -> PC'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void triggerDownloadFile(file)}
                            className="px-3 py-1.5 text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:bg-[#0067C0]/10 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeNav === 'windows-app' && (
            <WindowsAppInstallerView
              code={code}
              pairUrl={pairUrl}
              connectedPhonesCount={connectedPhones.length}
              directoryName={directoryHandle?.name ?? null}
              onChooseFolder={() => void chooseWindowsFolder()}
              onOpenWorkspace={() => setActiveNav('receive')}
              onOpenIphonePreview={() => setActiveNav('iphone-preview')}
            />
          )}
        </main>
      </div>

      <FilePreviewModal
        code={code}
        file={previewFile}
        onClose={() => setPreviewFile(null)}
        onSave={(file) => void triggerDownloadFile(file)}
      />
    </div>
  );
}
