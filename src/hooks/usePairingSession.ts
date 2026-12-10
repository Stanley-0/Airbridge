import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ClipboardNoteItem,
  ConnectedDevice,
  DeviceRole,
  FileTransferItem,
  ServerWsEvent,
} from '../types/transfer';
import { getFriendlyDeviceName } from '../utils/format';

export type SocketStatus = 'connecting' | 'connected' | 'reconnecting' | 'disconnected' | 'error';

interface FileSystemWritable {
  write: (data: Blob | BufferSource | string) => Promise<void>;
  close: () => Promise<void>;
}

export interface DirectoryHandleLike {
  name: string;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<{ createWritable: () => Promise<FileSystemWritable> }>;
}

interface UsePairingSessionOptions {
  code: string;
  role: DeviceRole;
  enabled: boolean;
}

export function usePairingSession({ code, role, enabled }: UsePairingSessionOptions) {
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selfId, setSelfId] = useState<string | null>(null);
  const [devices, setDevices] = useState<ConnectedDevice[]>([]);
  const [transfers, setTransfers] = useState<FileTransferItem[]>([]);
  const [notes, setNotes] = useState<ClipboardNoteItem[]>([]);
  const [directoryHandle, setDirectoryHandle] = useState<DirectoryHandleLike | null>(null);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState<boolean>(true);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const attemptRef = useRef(0);
  const autoSavedIdsRef = useRef<Set<string>>(new Set());
  const directoryHandleRef = useRef<DirectoryHandleLike | null>(null);
  const autoSaveRef = useRef<boolean>(true);

  directoryHandleRef.current = directoryHandle;
  autoSaveRef.current = autoSaveEnabled;

  const saveTransferToDirectory = useCallback(
    async (transfer: FileTransferItem, handle: DirectoryHandleLike) => {
      if (autoSavedIdsRef.current.has(transfer.id)) return;
      autoSavedIdsRef.current.add(transfer.id);

      try {
        const res = await fetch(`/api/sessions/${code}/files/${transfer.id}`);
        if (!res.ok) throw new Error('Could not fetch file bytes');
        const blob = await res.blob();
        const fileHandle = await handle.getFileHandle(transfer.name, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(blob);
        await writable.close();

        await fetch(`/api/sessions/${code}/files/${transfer.id}/ack`, { method: 'POST' });
        setSaveNotice(`Saved "${transfer.name}" to ${handle.name}`);
      } catch (err) {
        autoSavedIdsRef.current.delete(transfer.id);
        setSaveNotice(
          err instanceof Error
            ? `Auto-save failed for "${transfer.name}": ${err.message}`
            : `Auto-save failed for "${transfer.name}"`
        );
      }
    },
    [code]
  );

  const chooseWindowsFolder = useCallback(async () => {
    const win = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<DirectoryHandleLike>;
    };
    if (!win.showDirectoryPicker) {
      setSaveNotice(
        'Direct folder writing requires Microsoft Edge or Google Chrome on desktop. Use Save / Download All instead.'
      );
      return false;
    }
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
      setDirectoryHandle(handle);
      setSaveNotice(`Saving incoming files to folder: ${handle.name}`);
      return true;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return false;
      setSaveNotice(
        'Folder access was blocked in this embedded frame. Open the app in a full Edge/Chrome tab or use the Windows Desktop Receiver.'
      );
      return false;
    }
  }, []);

  const clearWindowsFolder = useCallback(() => {
    setDirectoryHandle(null);
    setSaveNotice(null);
  }, []);

  useEffect(() => {
    if (!enabled || !/^\d{6}$/.test(code)) return;

    let cancelled = false;

    const connect = () => {
      if (cancelled) return;
      setSocketStatus(attemptRef.current > 0 ? 'reconnecting' : 'connecting');
      setErrorMessage(null);

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const deviceName = encodeURIComponent(getFriendlyDeviceName(role));
      const wsUrl = `${protocol}//${window.location.host}/ws?code=${encodeURIComponent(code)}&role=${role}&deviceName=${deviceName}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        attemptRef.current = 0;
        setSocketStatus('connected');
        setErrorMessage(null);
      };

      ws.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data as string) as ServerWsEvent;
          switch (msg.type) {
            case 'session:state': {
              setSelfId(msg.selfId);
              setDevices(msg.payload.devices);
              setTransfers(msg.payload.transfers);
              setNotes(msg.payload.notes);
              break;
            }
            case 'session:error': {
              setErrorMessage(msg.message);
              setSocketStatus('error');
              break;
            }
            case 'peer:joined': {
              setDevices((prev) =>
                prev.some((d) => d.id === msg.device.id) ? prev : [...prev, msg.device]
              );
              break;
            }
            case 'peer:left': {
              setDevices((prev) => prev.filter((d) => d.id !== msg.deviceId));
              break;
            }
            case 'transfer:started': {
              setTransfers((prev) =>
                prev.some((t) => t.id === msg.transfer.id) ? prev : [msg.transfer, ...prev]
              );
              break;
            }
            case 'transfer:progress': {
              setTransfers((prev) =>
                prev.map((t) =>
                  t.id === msg.fileId
                    ? { ...t, bytesReceived: msg.bytesReceived, size: msg.size || t.size }
                    : t
                )
              );
              break;
            }
            case 'transfer:ready': {
              setTransfers((prev) => {
                const exists = prev.some((t) => t.id === msg.transfer.id);
                if (!exists) return [msg.transfer, ...prev];
                return prev.map((t) => (t.id === msg.transfer.id ? msg.transfer : t));
              });
              if (
                role === 'pc' &&
                msg.transfer.senderRole !== 'pc' &&
                autoSaveRef.current &&
                directoryHandleRef.current
              ) {
                void saveTransferToDirectory(msg.transfer, directoryHandleRef.current);
              }
              break;
            }
            case 'transfer:saved': {
              setTransfers((prev) =>
                prev.map((t) =>
                  t.id === msg.fileId ? { ...t, status: 'saved', savedAt: msg.savedAt } : t
                )
              );
              break;
            }
            case 'transfer:removed': {
              setTransfers((prev) => prev.filter((t) => t.id !== msg.fileId));
              break;
            }
            case 'transfer:error': {
              setTransfers((prev) =>
                prev.map((t) =>
                  t.id === msg.fileId ? { ...t, status: 'error', errorMessage: msg.message } : t
                )
              );
              break;
            }
            case 'note:received': {
              setNotes((prev) =>
                prev.some((n) => n.id === msg.note.id) ? prev : [msg.note, ...prev]
              );
              break;
            }
          }
        } catch {
          // Ignore malformed WS frames
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        wsRef.current = null;
        // Do not aggressively retry if the server explicitly rejected the pairing code
        setSocketStatus((current) => {
          if (current === 'error') return 'error';
          const delay = Math.min(1000 * Math.pow(1.6, attemptRef.current), 8000);
          attemptRef.current += 1;
          reconnectTimerRef.current = window.setTimeout(connect, delay);
          return 'reconnecting';
        });
      };

      ws.onerror = () => {
        if (cancelled) return;
        setSocketStatus('reconnecting');
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [code, role, enabled, saveTransferToDirectory]);

  const sendNote = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return false;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `note_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    wsRef.current.send(JSON.stringify({ type: 'note:send', id, text: trimmed }));
    return true;
  }, []);

  const triggerDownloadFile = useCallback(
    async (transfer: FileTransferItem) => {
      if (directoryHandleRef.current) {
        await saveTransferToDirectory(transfer, directoryHandleRef.current);
        return;
      }
      const a = document.createElement('a');
      a.href = `/api/sessions/${code}/files/${transfer.id}`;
      a.download = transfer.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      await fetch(`/api/sessions/${code}/files/${transfer.id}/ack`, { method: 'POST' });
    },
    [code, saveTransferToDirectory]
  );

  const removeTransfer = useCallback(
    async (fileId: string) => {
      await fetch(`/api/sessions/${code}/files/${fileId}`, { method: 'DELETE' });
    },
    [code]
  );

  return {
    socketStatus,
    errorMessage,
    selfId,
    devices,
    transfers,
    notes,
    directoryHandle,
    autoSaveEnabled,
    setAutoSaveEnabled,
    saveNotice,
    setSaveNotice,
    chooseWindowsFolder,
    clearWindowsFolder,
    sendNote,
    triggerDownloadFile,
    removeTransfer,
  };
}
