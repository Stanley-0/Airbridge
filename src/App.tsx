import { useCallback, useEffect, useState } from 'react';
import { IphoneSenderView } from './components/IphoneSenderView';
import { WindowsReceiverView } from './components/WindowsReceiverView';
import { detectIsMobileIos } from './utils/format';

const SESSION_CODE_KEY = 'airbridge_pc_pair_code';
const THEME_STORAGE_KEY = 'airbridge_theme';

function generateRandomSixDigits(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default function App() {
  const params = new URLSearchParams(window.location.search);
  const queryPairCode = (params.get('pair') || '').replace(/\D/g, '').slice(0, 6);
  const hasPairQuery = /^\d{6}$/.test(queryPairCode);

  const [mode, setMode] = useState<'pc' | 'phone'>(() => {
    if (hasPairQuery || detectIsMobileIos()) return 'phone';
    return 'pc';
  });

  const [pcCode, setPcCode] = useState<string>(() => {
    const saved = sessionStorage.getItem(SESSION_CODE_KEY);
    if (saved && /^\d{6}$/.test(saved)) return saved;
    const fresh = generateRandomSixDigits();
    sessionStorage.setItem(SESSION_CODE_KEY, fresh);
    return fresh;
  });

  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
  }, [isDark]);

  // Register PC session code on backend on initial load
  useEffect(() => {
    if (mode !== 'pc') return;
    void fetch('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: pcCode }),
    });
  }, [mode, pcCode]);

  const handleRegenerateCode = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (res.ok) {
        const data = (await res.json()) as { code: string };
        sessionStorage.setItem(SESSION_CODE_KEY, data.code);
        setPcCode(data.code);
        return;
      }
    } catch {
      // Fallback below
    }
    const fresh = generateRandomSixDigits();
    sessionStorage.setItem(SESSION_CODE_KEY, fresh);
    setPcCode(fresh);
  }, []);

  if (mode === 'phone') {
    return (
      <IphoneSenderView
        initialCode={hasPairQuery ? queryPairCode : pcCode}
        onSwitchToPc={() => {
          if (hasPairQuery) {
            const url = new URL(window.location.href);
            url.searchParams.delete('pair');
            window.history.replaceState({}, '', url.toString());
          }
          setMode('pc');
        }}
      />
    );
  }

  return (
    <WindowsReceiverView
      code={pcCode}
      onRegenerateCode={() => void handleRegenerateCode()}
      onOpenIphoneMode={() => setMode('phone')}
      isDark={isDark}
      onToggleTheme={() => setIsDark((prev) => !prev)}
    />
  );
}
