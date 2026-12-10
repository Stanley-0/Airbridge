export type DeviceRole = 'pc' | 'phone';

export type TransferStatus = 'uploading' | 'ready' | 'saved' | 'error';

export interface ConnectedDevice {
  id: string;
  role: DeviceRole;
  deviceName: string;
  connectedAt: number;
}

export interface FileTransferItem {
  id: string;
  name: string;
  size: number;
  bytesReceived: number;
  mimeType: string;
  status: TransferStatus;
  senderName: string;
  senderRole?: DeviceRole;
  createdAt: number;
  savedAt?: number;
  errorMessage?: string;
}

export interface ClipboardNoteItem {
  id: string;
  text: string;
  fromRole: DeviceRole;
  fromName: string;
  createdAt: number;
}

export interface SessionSnapshot {
  code: string;
  createdAt: number;
  devices: ConnectedDevice[];
  transfers: FileTransferItem[];
  notes: ClipboardNoteItem[];
}

export type ServerWsEvent =
  | { type: 'session:state'; payload: SessionSnapshot; selfId: string }
  | { type: 'session:error'; message: string }
  | { type: 'peer:joined'; device: ConnectedDevice }
  | { type: 'peer:left'; deviceId: string }
  | { type: 'transfer:started'; transfer: FileTransferItem }
  | { type: 'transfer:progress'; fileId: string; bytesReceived: number; size: number }
  | { type: 'transfer:ready'; transfer: FileTransferItem }
  | { type: 'transfer:saved'; fileId: string; savedAt: number }
  | { type: 'transfer:removed'; fileId: string }
  | { type: 'transfer:error'; fileId: string; message: string }
  | { type: 'note:received'; note: ClipboardNoteItem };
