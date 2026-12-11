import { useEffect, useState } from 'react';
import JSZip from 'jszip';
import { AppWindow, Check, Download, FolderDown, QrCode, ShieldCheck, Smartphone, Terminal, Wifi } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const BAT_LAUNCHER = `@echo off
title AirBridge PC — Local Windows Receiver
echo Starting AirBridge Local Wi-Fi Receiver...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0AirBridge-Local-Receiver.ps1"
pause
`;

const README_TXT = `AirBridge PC — Standalone Windows Local-Wi-Fi Receiver
====================================================

1. Extract this folder anywhere on your Windows 10 or Windows 11 PC.
2. Double-click "Start-AirBridge.bat".
3. A browser window will open showing your PC's local Wi-Fi URL (for example http://192.168.1.42:8787/).
4. Open that URL in Safari on your iPhone (on the same Wi-Fi network) and select photos, videos, or documents.
5. Every file saves directly into: %USERPROFILE%\\Downloads\\AirBridge Transfers
`;

export function WindowsAppInstallerView() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedNotice, setInstalledNotice] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState<string | null>(null);
  const [downloadingIosZip, setDownloadingIosZip] = useState(false);
  const [iosDownloadStatus, setIosDownloadStatus] = useState<string | null>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setInstalledNotice(true);
      setInstallPrompt(null);
    }
  };

  const handleDownloadCompanionZip = async () => {
    setDownloadingZip(true);
    setDownloadStatus(null);
    try {
      let blob: Blob | null = null;

      // Try server endpoint first, then static asset in public/downloads/
      for (const endpoint of ['/api/windows-companion.zip', '/downloads/AirBridge-Windows-Receiver.zip']) {
        try {
          const res = await fetch(endpoint);
          if (res.ok && res.headers.get('content-type')?.includes('zip')) {
            blob = await res.blob();
            break;
          }
        } catch {
          // Try next fallback
        }
      }

      // Client-side JSZip fallback if network/proxy blocks binary endpoint
      if (!blob) {
        const zip = new JSZip();
        zip.file('Start-AirBridge.bat', BAT_LAUNCHER);
        zip.file('README.txt', README_TXT);
        blob = await zip.generateAsync({ type: 'blob' });
      }

      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = 'AirBridge-Windows-Receiver.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
      setDownloadStatus('AirBridge-Windows-Receiver.zip download started.');
    } catch {
      setDownloadStatus('Could not download package. Check your browser download permissions.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadIosSwiftZip = async () => {
    setDownloadingIosZip(true);
    setIosDownloadStatus(null);
    try {
      let blob: Blob | null = null;
      for (const endpoint of ['/api/ios-swiftui-app.zip', '/downloads/AirBridge-iPhone-SwiftUI.zip']) {
        try {
          const res = await fetch(endpoint);
          if (res.ok && res.headers.get('content-type')?.includes('zip')) {
            blob = await res.blob();
            break;
          }
        } catch {
          // Try next fallback
        }
      }
      if (!blob) {
        setIosDownloadStatus('Could not download SwiftUI project archive.');
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = 'AirBridge-iPhone-SwiftUI.zip';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 3000);
      setIosDownloadStatus('AirBridge-iPhone-SwiftUI.zip download started.');
    } catch {
      setIosDownloadStatus('Could not download package. Check your browser download permissions.');
    } finally {
      setDownloadingIosZip(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
          AirBridge Setup &amp; Native Installers
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
          Install AirBridge PC onto Windows using the Setup Wizard, open the SwiftUI iPhone companion in Xcode, or pin this workspace as a standalone desktop window.
        </p>
      </div>

      {/* 3-Step Setup Guide */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
          Local Wi-Fi Setup Steps
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-slate-600 dark:text-slate-400">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              01. Run Windows Setup
            </div>
            <p className="leading-relaxed">
              Download the Windows Setup bundle below, extract it, and double-click <span className="font-mono text-slate-800 dark:text-slate-200">Setup-AirBridgePC.bat</span> to install <span className="font-mono text-slate-800 dark:text-slate-200">AirBridgePC.exe</span> with Start Menu &amp; Desktop shortcuts.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              02. Pair Your iPhone
            </div>
            <p className="leading-relaxed">
              Connect your iPhone and PC to the same Wi-Fi network, then scan the QR code inside AirBridge PC using your iPhone Camera or the native SwiftUI iPhone app.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              03. Send Both Ways
            </div>
            <p className="leading-relaxed">
              Send photos, 4K videos, and documents straight into <span className="font-mono text-slate-800 dark:text-slate-200">Downloads\AirBridge Transfers</span>, or drop files on Windows to download on iPhone.
            </p>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Option 1: Windows Setup Wizard + Native Desktop App (.zip) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-[#0067C0]/10 text-[#0067C0] dark:text-sky-400 flex items-center justify-center shrink-0">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Windows Setup Wizard (.zip)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Windows 10 &amp; Windows 11 · Includes Setup-AirBridgePC.bat
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Double-click <span className="font-mono text-xs text-slate-800 dark:text-slate-200">Setup-AirBridgePC.bat</span> to open the guided Windows Setup Wizard, choose your install folder, create Desktop &amp; Start Menu shortcuts, and install <span className="font-mono text-xs text-slate-800 dark:text-slate-200">AirBridgePC.exe</span> cleanly with an uninstaller.
            </p>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>Two-way local Wi-Fi transfers: iPhone → PC and PC → iPhone</span>
              </div>
              <div className="flex items-center gap-2.5">
                <FolderDown className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>Installs to LocalAppData with Start Menu shortcut &amp; uninstaller</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>No Admin rights required · Includes portable launcher &amp; C# source</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
            <button
              type="button"
              onClick={() => void handleDownloadCompanionZip()}
              disabled={downloadingZip}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap min-h-[42px] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingZip ? 'Preparing Setup...' : 'Download Windows Setup (.zip)'}</span>
            </button>
            {downloadStatus && (
              <p className="text-xs text-slate-600 dark:text-slate-400">{downloadStatus}</p>
            )}
          </div>
        </section>

        {/* Option 2: Pin / Install Desktop App Window (Edge / Chrome) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0">
                <AppWindow className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Pin to Windows Start Menu & Taskbar
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Microsoft Edge or Google Chrome · Standalone Window
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Install this workspace directly onto Windows as a native-feeling desktop window with its own taskbar icon, Start Menu entry, and direct folder-save permissions.
            </p>

            <ol className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400 list-decimal list-inside">
              <li>Open AirBridge PC in Microsoft Edge or Google Chrome on Windows.</li>
              <li>
                Click the <span className="font-medium text-slate-900 dark:text-slate-200">Install App</span> icon in the address bar (or Menu <span className="font-mono">...</span> → Apps → Install this site as an app).
              </li>
              <li>Pin AirBridge PC to your Windows Taskbar for one-click iPhone transfers anytime.</li>
            </ol>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            {installedNotice ? (
              <div className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700 dark:text-emerald-400 min-h-[42px]">
                <Check className="w-4 h-4" />
                <span>Installed to Windows</span>
              </div>
            ) : installPrompt ? (
              <button
                type="button"
                onClick={handleInstallPwa}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap min-h-[42px] cursor-pointer"
              >
                <AppWindow className="w-4 h-4" />
                <span>Install Desktop Window Now</span>
              </button>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 min-h-[42px] flex items-center">
                Use Edge or Chrome&apos;s address-bar install button to pin this window to Windows.
              </p>
            )}
          </div>
        </section>
      </div>

      {/* Option 3: Native iPhone SwiftUI App (.zip) */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0067C0]/10 text-[#0067C0] dark:text-sky-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Native SwiftUI iPhone App (.zip)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                iOS 16+ · Complete Xcode project (AirBridgeiOS.xcodeproj)
              </p>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Includes a clean Apple-native SwiftUI interface with a built-in <span className="font-mono text-xs text-slate-800 dark:text-slate-200">AVFoundation</span> QR scanner, <span className="font-mono text-xs text-slate-800 dark:text-slate-200">PhotosPicker</span> for 4K video and Camera Roll streaming, iCloud/Files picker, <span className="font-semibold text-slate-800 dark:text-slate-200">From PC</span> download inbox, and clipboard notes—built to pair directly with <span className="font-mono text-xs text-slate-800 dark:text-slate-200">AirBridgePC.exe</span> over Wi-Fi.
          </p>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 text-[#0067C0]" />
              <span>Built-in QR Scanner</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-[#0067C0]" />
              <span>Direct Local Wi-Fi Transfer</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FolderDown className="w-3.5 h-3.5 text-[#0067C0]" />
              <span>Ready to open in Xcode</span>
            </span>
          </div>
        </div>

        <div className="shrink-0 space-y-2">
          <button
            type="button"
            onClick={() => void handleDownloadIosSwiftZip()}
            disabled={downloadingIosZip}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap min-h-[42px] cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{downloadingIosZip ? 'Preparing Zip...' : 'Download SwiftUI iPhone App (.zip)'}</span>
          </button>
          {iosDownloadStatus && (
            <p className="text-xs text-slate-600 dark:text-slate-400">{iosDownloadStatus}</p>
          )}
        </div>
      </section>
    </div>
  );
}
