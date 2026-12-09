import { useEffect, useState } from 'react';
import { AppWindow, Check, Download, FolderDown, ShieldCheck, Terminal, Wifi } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function WindowsAppInstallerView() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedNotice, setInstalledNotice] = useState(false);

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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 text-balance">
          Run AirBridge PC as a Dedicated Windows App
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
          Use AirBridge right inside a standalone Windows 10/11 desktop window, or download the local-Wi-Fi Windows Receiver package to transfer gigabytes over your home router directly into your Downloads folder.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Option 1: Standalone Local-Wi-Fi Windows Receiver (.zip) */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-lg bg-[#0067C0]/10 text-[#0067C0] dark:text-sky-400 flex items-center justify-center shrink-0">
                <Terminal className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Windows Local-Wi-Fi Receiver (.zip)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Windows 10 & Windows 11 · Zero dependencies
                </p>
              </div>
            </div>

            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Downloads a lightweight, inspectable PowerShell and batch launcher (<span className="font-mono text-xs text-slate-800 dark:text-slate-200">Start-AirBridge.bat</span>). Double-clicking it starts a local receiver on your PC that saves iPhone files straight into <span className="font-mono text-xs text-slate-800 dark:text-slate-200">%USERPROFILE%\Downloads\AirBridge Transfers</span>.
            </p>

            <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5 text-xs text-slate-600 dark:text-slate-400">
              <div className="flex items-center gap-2.5">
                <Wifi className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>Full local Wi-Fi transfer speed without internet upload limits</span>
              </div>
              <div className="flex items-center gap-2.5">
                <FolderDown className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>Writes incoming photos and 4K videos directly to your Windows disk</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[#0067C0] shrink-0" />
                <span>Plain-text PowerShell script using built-in Windows .NET HttpListener</span>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <a
              href="/api/windows-companion.zip"
              download="AirBridge-Windows-Receiver.zip"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap min-h-[42px]"
            >
              <Download className="w-4 h-4" />
              <span>Download Windows Receiver (.zip)</span>
            </a>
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
    </div>
  );
}
