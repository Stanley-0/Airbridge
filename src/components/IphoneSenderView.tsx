import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Clipboard,
  Download,
  File as FileIcon,
  Image as ImageIcon,
  Laptop,
  Send,
  Smartphone,
  Upload,
  Video,
  AlertCircle,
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
}

export function IphoneSenderView({ initialCode, onSwitchToPc }: IphoneSenderViewProps) {
  const [codeInput, setCodeInput] = useState(initialCode);
  const [activeCode, setActiveCode] = useState(/^\d{6}$/.test(initialCode) ? initialCode : '');
  const [activeTab, setActiveTab] = useState<'files' | 'inbox' | 'notes'>('files');
  const [localUploads, setLocalUploads] = useState<LocalUploadItem[]>([]);
  const [noteInput, setNoteInput] = useState('');
  const [noteSentFeedback, setNoteSentFeedback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const { socketStatus, errorMessage, devices, transfers, notes, sendNote } = usePairingSession({
    code: activeCode,
    role: 'phone',
    enabled: /^\d{6}$/.test(activeCode),
  });

  const pcPeers = devices.filter((d) => d.role === 'pc');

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
    if (cat === 'image') return <ImageIcon className="w-5 h-5 text-[#0067C0]" />;
    if (cat === 'video') return <Video className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />;
    return <FileIcon className="w-5 h-5 text-slate-600 dark:text-slate-300" />;
  };

  // Pairing Code Entry Screen
  if (!activeCode || socketStatus === 'error') {
    return (
      <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col">
        <header className="sticky top-0 z-30 h-14 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-semibold text-base whitespace-nowrap">
            <Smartphone className="w-4 h-4 text-[#0067C0]" />
            <span>AirBridge iPhone Sender</span>
          </div>
          <button
            type="button"
            onClick={onSwitchToPc}
            className="text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 min-h-[44px] px-2 cursor-pointer"
          >
            PC Receiver Mode
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-5">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
              Pair with your Windows PC
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Enter the 6-digit pairing code shown on your Windows PC screen, or scan the QR code using your iPhone Camera.
            </p>

            {errorMessage && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleJoinSubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="pair-code-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2"
                >
                  6-digit Windows pairing code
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
                  className="w-full h-14 px-4 text-center text-2xl font-mono tracking-[0.3em] font-semibold bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
                />
              </div>

              <button
                type="submit"
                disabled={codeInput.length !== 6}
                className="w-full h-12 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-45 text-white font-medium text-sm transition-colors cursor-pointer"
              >
                Connect to Windows PC
              </button>
            </form>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6F9] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 flex flex-col pb-24">
      <header className="sticky top-0 z-30 h-14 px-4 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveCode('')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700 dark:text-slate-300 min-h-[44px] px-1 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Change PC</span>
        </button>

        <div className="text-center min-w-0">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            {pcPeers.length > 0 ? pcPeers[0].deviceName : 'Windows PC'}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            Code {activeCode} · {socketStatus === 'connected' ? 'Connected' : 'Connecting'}
          </div>
        </div>

        <button
          type="button"
          onClick={onSwitchToPc}
          className="text-xs font-medium text-[#0067C0] dark:text-sky-400 whitespace-nowrap shrink-0 min-h-[44px] px-1 cursor-pointer"
        >
          PC View
        </button>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 pt-5 space-y-5">
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('files')}
            className={`min-h-[44px] text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap px-2 cursor-pointer ${
              activeTab === 'files'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Send to PC
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('inbox')}
            className={`min-h-[44px] text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap px-2 cursor-pointer ${
              activeTab === 'inbox'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {transfers.some((t) => t.senderRole === 'pc')
              ? `From PC (${transfers.filter((t) => t.senderRole === 'pc').length})`
              : 'From PC'}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notes')}
            className={`min-h-[44px] text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap px-2 cursor-pointer ${
              activeTab === 'notes'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Notes
          </button>
        </div>

        {pcPeers.length === 0 && (
          <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/70 flex items-center gap-3 text-sm text-amber-900 dark:text-amber-200">
            <Laptop className="w-5 h-5 shrink-0" />
            <span>Waiting for your Windows PC window to stay open on code {activeCode}.</span>
          </div>
        )}

        {activeTab === 'inbox' ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Files Sent from Windows PC
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {transfers.filter((t) => t.senderRole === 'pc').length} items
              </span>
            </div>

            {transfers.filter((t) => t.senderRole === 'pc').length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Download className="w-9 h-9 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  No files from your PC yet
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                  Click Send to iPhone or drop files on your Windows PC window to download them here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {transfers
                  .filter((t) => t.senderRole === 'pc')
                  .map((file) => {
                    const pct =
                      file.size > 0
                        ? Math.min(100, Math.round((file.bytesReceived / file.size) * 100))
                        : 0;
                    const ready = file.status === 'ready' || file.status === 'saved';

                    return (
                      <div key={file.id} className="px-5 py-3.5 flex items-center gap-3.5">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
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
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-xl min-h-[40px] whitespace-nowrap shrink-0"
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
        ) : activeTab === 'files' ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Sent to Windows PC
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                {localUploads.length} items
              </span>
            </div>

            {localUploads.length === 0 && transfers.length === 0 ? (
              <div className="px-6 py-12 text-center">
                <Upload className="w-9 h-9 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Ready to send from iPhone
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xs mx-auto leading-relaxed">
                  Tap the button below to pick photos, 4K videos, PDFs, or folders from your iPhone Library or Files app.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {localUploads.map((item) => {
                  const pct =
                    item.size > 0 ? Math.min(100, Math.round((item.loaded / item.size) * 100)) : 0;
                  const matchingServer = transfers.find((t) => t.id === item.id);
                  const savedOnPc = matchingServer?.status === 'saved';

                  return (
                    <div key={item.id} className="px-5 py-3.5 flex items-center gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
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
                              ? 'Saved on Windows PC'
                              : item.status === 'sent'
                                ? 'Delivered to PC'
                                : `Sending ${pct}%`}
                        </div>
                        {item.status === 'uploading' && (
                          <div className="mt-2 h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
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
        ) : (
          <div className="space-y-4">
            <form
              onSubmit={handleSendNote}
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-3"
            >
              <label
                htmlFor="iphone-note-input"
                className="block text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Send text or web link to PC
              </label>
              <textarea
                id="iphone-note-input"
                rows={4}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Paste a URL, verification code, or note from your iPhone..."
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0067C0]"
              />
              <button
                type="submit"
                disabled={!noteInput.trim()}
                className="w-full h-12 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-45 text-white font-medium text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{noteSentFeedback ? 'Sent to Windows PC' : 'Send to PC Clipboard'}</span>
              </button>
            </form>

            {notes.length > 0 && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800">
                {notes.map((n) => (
                  <div key={n.id} className="p-4 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm text-slate-900 dark:text-slate-100 break-words whitespace-pre-wrap">
                        {n.text}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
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

      {activeTab === 'files' && (
        <div className="fixed bottom-0 left-0 right-0 z-30 p-4 bg-gradient-to-t from-[#F4F6F9] via-[#F4F6F9] to-transparent dark:from-[#0B1120] dark:via-[#0B1120]">
          <div className="max-w-2xl mx-auto">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              onChange={handleFilesSelected}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-12 rounded-xl bg-[#0067C0] hover:bg-[#005A9E] active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-[#0067C0]/20 transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select Photos, Videos, or Files</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
