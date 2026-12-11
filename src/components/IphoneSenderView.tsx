import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  Clipboard,
  ClipboardPaste,
  Download,
  File as FileIcon,
  FolderOpen,
  Image as ImageIcon,
  Laptop,
  Monitor,
  NotebookPen,
  Search,
  Send,
  Smartphone,
  Upload,
  Video,
} from 'lucide-react';
import { usePairingSession } from '../hooks/usePairingSession';
import { formatBytes, formatTime, getFileCategory, getFriendlyDeviceName } from '../utils/format';

interface LocalUploadItem {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  loaded: number;
  status: 'queued' | 'uploading' | 'sent' | 'error';
  error?: string;
}

interface IphoneSenderViewProps {
  initialCode: string;
  onSwitchToPc: () => void;
  embedded?: boolean;
}

export function IphoneSenderView({
  initialCode,
  onSwitchToPc,
  embedded = false,
}: IphoneSenderViewProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(/^\d{6}$/.test(initialCode) ? initialCode : '');
  const [activeTab, setActiveTab] = useState<'files' | 'inbox' | 'notes'>('files');
  const [localUploads, setLocalUploads] = useState<LocalUploadItem[]>([]);
  const [inboxQuery, setInboxQuery] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [noteSentFeedback, setNoteSentFeedback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);

  const { socketStatus, errorMessage, devices, transfers, notes, sendNote } = usePairingSession({
    code: activeCode,
    role: 'phone',
    enabled: /^\d{6}$/.test(activeCode),
  });

  const pcPeers = devices.filter((d) => d.role === 'pc');
  const fromPcFiles = transfers.filter((t) => t.senderRole === 'pc');
  const filteredInbox = inboxQuery.trim()
    ? fromPcFiles.filter((f) => f.name.toLowerCase().includes(inboxQuery.trim().toLowerCase()))
    : fromPcFiles;

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = codeInput.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length === 6) {
      setActiveCode(cleaned);
    }
  };

  const uploadSingleFile = (file: File, targetCode: string) => {
    const fileId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '')
        : `f_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const item: LocalUploadItem = {
      id: fileId,
      name: file.name,
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      loaded: 0,
      status: 'uploading',
    };

    setLocalUploads((prev) => [item, ...prev]);

    return new Promise<void>((resolve) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `/api/sessions/${targetCode}/upload`, true);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Id', fileId);
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
      xhr.setRequestHeader('X-File-Size', String(file.size));
      xhr.setRequestHeader('X-File-Type', file.type || 'application/octet-stream');
      xhr.setRequestHeader('X-Device-Name', getFriendlyDeviceName('phone'));
      xhr.setRequestHeader('X-Sender-Role', 'phone');

      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable) {
          setLocalUploads((prev) =>
            prev.map((u) => (u.id === fileId ? { ...u, loaded: ev.loaded } : u))
          );
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setLocalUploads((prev) =>
            prev.map((u) =>
              u.id === fileId ? { ...u, loaded: file.size, status: 'sent' } : u
            )
          );
        } else {
          let errText = 'Upload failed';
          try {
            const parsed = JSON.parse(xhr.responseText) as { error?: string };
            if (parsed.error) errText = parsed.error;
          } catch {
            // Keep default
          }
          setLocalUploads((prev) =>
            prev.map((u) => (u.id === fileId ? { ...u, status: 'error', error: errText } : u))
          );
        }
        resolve();
      };

      xhr.onerror = () => {
        setLocalUploads((prev) =>
          prev.map((u) =>
            u.id === fileId ? { ...u, status: 'error', error: 'Network error during upload' } : u
          )
        );
        resolve();
      };

      xhr.send(file);
    });
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length || !activeCode) return;
    e.target.value = '';

    for (const file of files) {
      await uploadSingleFile(file, activeCode);
    }
  };

  const handleSendNote = (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    const ok = sendNote(noteInput);
    if (ok) {
      setNoteInput('');
      setNoteSentFeedback(true);
      window.setTimeout(() => setNoteSentFeedback(false), 1800);
    }
  };

  const renderCategoryIcon = (mime: string, name: string) => {
    const cat = getFileCategory(mime, name);
    if (cat === 'image') return <ImageIcon className="w-5 h-5 text-[#0067C0] dark:text-sky-400" />;
    if (cat === 'video') return <Video className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />;
    return <FileIcon className="w-5 h-5 text-slate-600 dark:text-slate-300" />;
  };

  const containerShellClass = embedded
    ? 'h-full bg-[#F2F2F7] dark:bg-black text-slate-900 dark:text-slate-100 flex flex-col overflow-hidden'
    : 'min-h-screen bg-[#F2F2F7] dark:bg-black text-slate-900 dark:text-slate-100 flex flex-col pb-16';

  // Pairing Code Entry Screen
  if (!activeCode || socketStatus === 'error') {
    return (
      <div className={containerShellClass}>
        <header className="sticky top-0 z-30 h-12 px-4 bg-[#F2F2F7]/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-display font-semibold text-sm whitespace-nowrap">
            <Smartphone className="w-4 h-4 text-[#0067C0] dark:text-sky-400" />
            <span>AirBridge</span>
          </div>
          {!embedded && (
            <button
              type="button"
              onClick={onSwitchToPc}
              className="text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 min-h-[44px] px-2 cursor-pointer"
            >
              PC Mode
            </button>
          )}
        </header>

        <main className="flex-1 overflow-y-auto flex items-center justify-center p-5">
          <div className="w-full max-w-md space-y-4">
            <div className="bg-white dark:bg-[#1C1C1E] rounded-2xl p-6 text-center space-y-4 border border-black/5 dark:border-white/10">
              <div className="mx-auto w-36 h-16 rounded-2xl bg-[#0067C0]/10 dark:bg-sky-500/15 flex items-center justify-center gap-3">
                <Smartphone className="w-7 h-7 text-[#0067C0] dark:text-sky-400" />
                <span className="text-slate-400 font-semibold">↔</span>
                <Monitor className="w-7 h-7 text-slate-800 dark:text-slate-100" />
              </div>

              <div>
                <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
                  Pair with Windows PC
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  Enter the 6-digit pairing code shown on your Windows PC, or scan the QR code with your iPhone Camera.
                </p>
              </div>

              {errorMessage && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleJoinSubmit} className="space-y-3.5 text-left">
                <div>
                  <label
                    htmlFor="pair-code-input"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5"
                  >
                    6-digit pairing code
                  </label>
                  <input
                    id="pair-code-input"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={6}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full h-13 px-4 text-center text-2xl font-mono tracking-[0.28em] font-semibold bg-[#F2F2F7] dark:bg-black border border-slate-200 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={codeInput.length !== 6}
                  className="w-full h-12 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-45 text-white font-semibold text-sm transition-colors cursor-pointer"
                >
                  Connect to Windows PC
                </button>
              </form>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className={containerShellClass}>
      {/* Apple-style Navigation Bar */}
      <header className="sticky top-0 z-30 h-12 px-4 bg-[#F2F2F7]/90 dark:bg-[#1C1C1E]/90 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
        <button
          type="button"
          onClick={() => setActiveCode('')}
          className="inline-flex items-center gap-1 text-sm font-medium text-[#0067C0] dark:text-sky-400 min-h-[44px] px-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Switch</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {activeTab === 'files'
              ? 'Send to PC'
              : activeTab === 'inbox'
                ? 'From PC'
                : 'Notes'}
          </div>
        </div>

        {embedded ? (
          <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            {activeCode}
          </span>
        ) : (
          <button
            type="button"
            onClick={onSwitchToPc}
            className="text-xs font-medium text-[#0067C0] dark:text-sky-400 whitespace-nowrap shrink-0 min-h-[44px] px-1 cursor-pointer"
          >
            PC View
          </button>
        )}
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 overflow-y-auto w-full max-w-2xl mx-auto px-4 pt-4 pb-6 space-y-4">
        <input
          ref={mediaInputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          onChange={handleFilesSelected}
          className="hidden"
        />
        <input
          ref={fileInputRef}
          type="file"
          multiple
          onChange={handleFilesSelected}
          className="hidden"
        />

        {/* Connected Windows PC Banner */}
        <div className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl p-3.5 flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              pcPeers.length > 0
                ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
            }`}
          >
            <Laptop className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {pcPeers.length > 0 ? pcPeers[0].deviceName : 'Waiting for Windows PC'}
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              Code {activeCode} · {socketStatus === 'connected' ? 'Wi-Fi Ready' : 'Connecting'}
            </div>
          </div>
        </div>

        {activeTab === 'files' && (
          <div className="space-y-4">
            {/* SwiftUI-inspired dual quick-pick tiles */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl p-4 text-left hover:border-[#0067C0]/60 active:scale-[0.98] transition-all cursor-pointer min-h-[108px]"
              >
                <div className="w-10 h-10 rounded-xl bg-[#0067C0]/12 text-[#0067C0] dark:text-sky-400 flex items-center justify-center mb-3">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Photos &amp; Videos
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Camera Roll
                </div>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl p-4 text-left hover:border-indigo-500/60 active:scale-[0.98] transition-all cursor-pointer min-h-[108px]"
              >
                <div className="w-10 h-10 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-3">
                  <FolderOpen className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Files &amp; Docs
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  iCloud &amp; On iPhone
                </div>
              </button>
            </div>

            <div className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sent to Windows PC
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {localUploads.length} items
                </span>
              </div>

              {localUploads.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Ready to send over Wi-Fi
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                    Choose Photos &amp; Videos or Files &amp; Docs above to stream directly to your Windows PC.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {localUploads.map((item) => {
                    const pct =
                      item.size > 0 ? Math.min(100, Math.round((item.loaded / item.size) * 100)) : 0;
                    const matchingServer = transfers.find((t) => t.id === item.id);
                    const savedOnPc = matchingServer?.status === 'saved';

                    return (
                      <div key={item.id} className="px-4 py-3 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#F2F2F7] dark:bg-white/10 flex items-center justify-center shrink-0">
                          {renderCategoryIcon(item.mimeType, item.name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {item.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            {formatBytes(item.size)} ·{' '}
                            {item.status === 'error'
                              ? item.error || 'Failed'
                              : savedOnPc
                                ? 'Saved on PC'
                                : item.status === 'sent'
                                  ? 'Delivered'
                                  : `Sending ${pct}%`}
                          </div>
                          {item.status === 'uploading' && (
                            <div className="mt-1.5 h-1.5 w-full bg-slate-100 dark:bg-white/10 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-[#0067C0] transition-all duration-150"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          )}
                        </div>
                        {item.status === 'sent' && (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'inbox' && (
          <div className="space-y-3">
            {fromPcFiles.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={inboxQuery}
                  onChange={(e) => setInboxQuery(e.target.value)}
                  placeholder="Filter PC files..."
                  className="w-full h-10 pl-10 pr-3 text-sm bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                />
              </div>
            )}

            <div className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-slate-200/80 dark:border-white/10 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Files from Windows PC
                </h2>
                <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {filteredInbox.length} items
                </span>
              </div>

              {filteredInbox.length === 0 ? (
                <div className="px-6 py-12 text-center">
                  <Download className="w-8 h-8 text-slate-400 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    {fromPcFiles.length === 0 ? 'No files from PC yet' : 'No matching files'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                    Drag &amp; drop files onto the Windows PC screen or click Send to iPhone to download them here.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {filteredInbox.map((file) => {
                    const pct =
                      file.size > 0
                        ? Math.min(100, Math.round((file.bytesReceived / file.size) * 100))
                        : 0;
                    const ready = file.status === 'ready' || file.status === 'saved';

                    return (
                      <div key={file.id} className="px-4 py-3 flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#F2F2F7] dark:bg-white/10 flex items-center justify-center shrink-0">
                          {renderCategoryIcon(file.mimeType, file.name)}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {file.name}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                            {formatBytes(file.size)} ·{' '}
                            {ready ? formatTime(file.createdAt) : `Receiving ${pct}%`}
                          </div>
                        </div>
                        {ready && (
                          <a
                            href={`/api/sessions/${activeCode}/files/${file.id}`}
                            download={file.name}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-xl min-h-[38px] whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </a>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'notes' && (
          <div className="space-y-4">
            <form
              onSubmit={handleSendNote}
              className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="iphone-note-input"
                  className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  Send text or web link to PC
                </label>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard
                      .readText()
                      .then((t) => {
                        if (t) setNoteInput(t);
                      })
                      .catch(() => {});
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 bg-[#F2F2F7] dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 rounded-lg cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>Paste</span>
                </button>
              </div>
              <textarea
                id="iphone-note-input"
                rows={4}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Paste a URL, verification code, or note from your iPhone..."
                className="w-full p-3 text-sm bg-[#F2F2F7] dark:bg-black border border-slate-200 dark:border-white/10 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              <button
                type="submit"
                disabled={!noteInput.trim()}
                className="w-full h-11 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-45 text-white font-semibold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{noteSentFeedback ? 'Sent to Windows PC' : 'Send to PC Clipboard'}</span>
              </button>
            </form>

            {notes.length > 0 && (
              <div className="bg-white dark:bg-[#1C1C1E] border border-black/5 dark:border-white/10 rounded-2xl divide-y divide-slate-200/80 dark:divide-white/10">
                {notes.map((n) => (
                  <div key={n.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-slate-100 break-words whitespace-pre-wrap">
                        {n.text}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                        {n.fromName} · {formatTime(n.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void navigator.clipboard.writeText(n.text)}
                      aria-label="Copy text"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-500 hover:text-[#0067C0] shrink-0 cursor-pointer"
                    >
                      <Clipboard className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Native iOS TabView Bottom Bar */}
      <nav
        aria-label="iPhone Tabs"
        className={`${
          embedded ? 'shrink-0' : 'fixed bottom-0 left-0 right-0 z-30'
        } h-14 bg-[#F2F2F7]/95 dark:bg-[#1C1C1E]/95 backdrop-blur-xl border-t border-slate-200/80 dark:border-white/10 grid grid-cols-3 items-center`}
      >
        <button
          type="button"
          onClick={() => setActiveTab('files')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
            activeTab === 'files'
              ? 'text-[#0067C0] dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ArrowUpCircle className="w-5 h-5" />
          <span className="text-[10px] font-medium whitespace-nowrap">Send to PC</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('inbox')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
            activeTab === 'inbox'
              ? 'text-[#0067C0] dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <ArrowDownCircle className="w-5 h-5" />
          <span className="text-[10px] font-medium whitespace-nowrap">
            {fromPcFiles.length > 0 ? `From PC (${fromPcFiles.length})` : 'From PC'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('notes')}
          className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
            activeTab === 'notes'
              ? 'text-[#0067C0] dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <NotebookPen className="w-5 h-5" />
          <span className="text-[10px] font-medium whitespace-nowrap">Notes</span>
        </button>
      </nav>
    </div>
  );
}
