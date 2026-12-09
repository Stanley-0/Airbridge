export type FileCategory = 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatTime(timestamp: number): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function getFileCategory(mimeType: string, filename: string): FileCategory {
  const lowerMime = mimeType.toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() || '';

  if (
    lowerMime.startsWith('image/') ||
    ['heic', 'heif', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'dng', 'raw'].includes(ext)
  ) {
    return 'image';
  }
  if (
    lowerMime.startsWith('video/') ||
    ['mov', 'mp4', 'm4v', 'avi', 'mkv', 'webm'].includes(ext)
  ) {
    return 'video';
  }
  if (
    lowerMime.startsWith('audio/') ||
    ['m4a', 'mp3', 'wav', 'aac', 'flac', 'ogg'].includes(ext)
  ) {
    return 'audio';
  }
  if (
    lowerMime.includes('pdf') ||
    lowerMime.includes('word') ||
    lowerMime.includes('spreadsheet') ||
    lowerMime.includes('presentation') ||
    lowerMime.startsWith('text/') ||
    ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'md', 'pages', 'numbers'].includes(ext)
  ) {
    return 'document';
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return 'archive';
  }
  return 'other';
}

export function isPreviewableImage(mimeType: string, filename: string): boolean {
  const lower = mimeType.toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return (
    ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'].includes(lower) ||
    ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)
  );
}

export function isPreviewableVideo(mimeType: string, filename: string): boolean {
  const lower = mimeType.toLowerCase();
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return (
    ['video/mp4', 'video/webm', 'video/quicktime'].includes(lower) ||
    ['mp4', 'webm', 'mov', 'm4v'].includes(ext)
  );
}

export function detectIsMobileIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua);
}

export function getFriendlyDeviceName(role: 'pc' | 'phone'): string {
  if (typeof navigator === 'undefined') return role === 'pc' ? 'Windows PC' : 'iPhone';
  const ua = navigator.userAgent || '';
  if (role === 'phone') {
    if (/iPhone/i.test(ua)) return 'iPhone (Safari)';
    if (/iPad/i.test(ua)) return 'iPad';
    if (/Android/i.test(ua)) return 'Mobile Browser';
    return 'iPhone Sender';
  }
  if (/Windows NT 10\.0/i.test(ua)) return 'Windows 10/11 PC';
  if (/Windows/i.test(ua)) return 'Windows PC';
  if (/Macintosh/i.test(ua)) return 'Desktop Browser';
  return 'PC Receiver';
}
