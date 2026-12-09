import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy } from 'lucide-react';

interface QrCodeBoxProps {
  url: string;
}

export function QrCodeBox({ url }: QrCodeBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    void QRCode.toCanvas(canvasRef.current, url, {
      width: 176,
      margin: 2,
      color: {
        dark: '#0F172A',
        light: '#FFFFFF',
      },
    });
  }, [url]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div className="flex flex-col items-center">
      <div className="p-3 bg-white rounded-xl border border-slate-200 dark:border-slate-700">
        <canvas ref={canvasRef} className="block w-[176px] h-[176px]" aria-label="iPhone pairing QR code" />
      </div>
      <button
        type="button"
        onClick={handleCopy}
        className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-[#0067C0] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0 min-h-[36px] px-2 cursor-pointer"
      >
        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
        <span>{copied ? 'Pairing link copied' : 'Copy iPhone link'}</span>
      </button>
    </div>
  );
}
