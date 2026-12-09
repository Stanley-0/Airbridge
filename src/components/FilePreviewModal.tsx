import { Download, FileText, X } from 'lucide-react';
import type { FileTransferItem } from '../types/transfer';
import { formatBytes, isPreviewableImage, isPreviewableVideo } from '../utils/format';

interface FilePreviewModalProps {
  code: string;
  file: FileTransferItem | null;
  onClose: () => void;
  onSave: (file: FileTransferItem) => void;
}

export function FilePreviewModal({ code, file, onClose, onSave }: FilePreviewModalProps) {
  if (!file) return null;

  const inlineUrl = `/api/sessions/${code}/files/${file.id}?inline=1`;
  const showImage = isPreviewableImage(file.mimeType, file.name);
  const showVideo = isPreviewableVideo(file.mimeType, file.name);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preview-file-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="min-w-0">
            <h3
              id="preview-file-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {file.name}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              {formatBytes(file.size)} · {file.mimeType || 'Unknown type'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSave(file)}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0067C0] hover:bg-[#005A9E] rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Save to PC</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="inline-flex items-center justify-center w-10 h-10 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="bg-slate-100 dark:bg-slate-950 flex items-center justify-center min-h-[320px] max-h-[70vh] p-6 overflow-auto">
          {showImage ? (
            <img
              src={inlineUrl}
              alt={file.name}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-[62vh] object-contain rounded-lg"
            />
          ) : showVideo ? (
            <video
              src={inlineUrl}
              controls
              playsInline
              className="max-w-full max-h-[62vh] rounded-lg bg-black"
            />
          ) : (
            <div className="text-center py-12 max-w-sm">
              <FileText className="w-12 h-12 text-slate-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Preview unavailable for this format
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Save the file directly to your Windows PC to open it with your default desktop app.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
