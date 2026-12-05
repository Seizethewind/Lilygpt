import type { ServerAttachedDocument } from '../serverTypes/serverTypes.ts';

const TELEGRAM_API_BASE = 'https://api.telegram.org';
export const MAX_TELEGRAM_IMAGE_BYTES = 4 * 1024 * 1024;

export interface TelegramPhotoSize {
  file_id: string;
  file_size?: number;
  width?: number;
  height?: number;
}

interface TelegramGetFileResult {
  ok: boolean;
  result?: { file_id?: string; file_size?: number; file_path?: string };
  description?: string;
}

export function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function inferImageMimeType(filePath?: string, explicitMime?: string): string {
  const cleanExplicit = explicitMime?.split(';')[0].trim().toLowerCase() ?? '';
  if (cleanExplicit.startsWith('image/')) return cleanExplicit;
  const lower = (filePath ?? '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return 'image/jpeg';
}

export function pickBestTelegramPhoto(photos: TelegramPhotoSize[]): TelegramPhotoSize {
  const valid = photos.filter((p) => Boolean(p?.file_id));
  if (valid.length === 0) {
    throw new Error('Telegram update did not contain a valid photo attachment.');
  }
  const withinLimit = valid.filter((p) => (p.file_size ?? 0) <= MAX_TELEGRAM_IMAGE_BYTES);
  if (withinLimit.length === 0) {
    throw new Error('Telegram photo exceeds the 4 MB maximum image size.');
  }
  return withinLimit.reduce((best, cur) => {
    const bestScore = best.file_size ?? (best.width ?? 0) * (best.height ?? 0);
    const curScore = cur.file_size ?? (cur.width ?? 0) * (cur.height ?? 0);
    return curScore >= bestScore ? cur : best;
  });
}

export async function downloadTelegramImageFromMessage(
  botToken: string,
  msg?: { photo?: TelegramPhotoSize[]; document?: { file_id?: string; file_name?: string; mime_type?: string; file_size?: number } }
): Promise<ServerAttachedDocument | null> {
  const docFile = msg?.document;
  if (docFile?.file_id && docFile.mime_type?.toLowerCase().startsWith('image/')) {
    return downloadTelegramImageAsDocument(botToken, {
      fileId: docFile.file_id, mimeType: docFile.mime_type, fileName: docFile.file_name, fileSize: docFile.file_size,
    });
  }
  if (msg?.photo?.length) {
    const best = pickBestTelegramPhoto(msg.photo);
    return downloadTelegramImageAsDocument(botToken, {
      fileId: best.file_id, mimeType: 'image/jpeg', fileName: 'telegram-photo.jpg', fileSize: best.file_size,
    });
  }
  return null;
}

export async function downloadTelegramImageAsDocument(
  botToken: string,
  target: { fileId: string; mimeType?: string; fileName?: string; fileSize?: number }
): Promise<ServerAttachedDocument> {
  if (target.fileSize && target.fileSize > MAX_TELEGRAM_IMAGE_BYTES) {
    throw new Error('Image exceeds the 4 MB maximum size limit.');
  }

  const infoUrl = `${TELEGRAM_API_BASE}/bot${encodeURIComponent(botToken)}/getFile?file_id=${encodeURIComponent(target.fileId)}`;
  let infoData: TelegramGetFileResult | null = null;
  try {
    const infoRes = await fetch(infoUrl, { signal: AbortSignal.timeout(10_000) });
    infoData = (await infoRes.json().catch(() => null)) as TelegramGetFileResult | null;
  } catch {
    throw new Error('Could not reach Telegram to look up the image file.');
  }

  const filePath = infoData?.result?.file_path;
  if (!infoData?.ok || !filePath) {
    throw new Error(infoData?.description || 'Telegram did not return a downloadable file path.');
  }

  const fileSizeHint = infoData.result?.file_size ?? target.fileSize;
  if (fileSizeHint && fileSizeHint > MAX_TELEGRAM_IMAGE_BYTES) {
    throw new Error('Image exceeds the 4 MB maximum size limit.');
  }

  const mimeType = inferImageMimeType(filePath, target.mimeType);
  if (!mimeType.startsWith('image/')) {
    throw new Error(`Unsupported file type (${mimeType}). Send a PNG, JPEG, WEBP, or GIF image.`);
  }

  const fileUrl = `${TELEGRAM_API_BASE}/file/bot${encodeURIComponent(botToken)}/${filePath.replace(/^\/+/, '')}`;
  let bytes: Uint8Array;
  try {
    const dlRes = await fetch(fileUrl, { signal: AbortSignal.timeout(15_000) });
    if (!dlRes.ok) throw new Error(`HTTP ${dlRes.status}`);
    bytes = new Uint8Array(await dlRes.arrayBuffer());
  } catch (err) {
    const detail = err instanceof Error && /^HTTP \d+$/.test(err.message) ? ` (${err.message})` : '';
    throw new Error(`Failed to download image from Telegram${detail}.`);
  }

  if (bytes.byteLength === 0) {
    throw new Error('Downloaded Telegram image was empty.');
  }
  if (bytes.byteLength > MAX_TELEGRAM_IMAGE_BYTES) {
    throw new Error('Image exceeds the 4 MB maximum size limit.');
  }

  const fallbackName = filePath.split('/').pop() || 'telegram-image.jpg';
  return {
    id: `tg-img-${Date.now()}`,
    name: target.fileName || fallbackName,
    mimeType,
    sizeBytes: bytes.byteLength,
    base64Data: bytesToBase64(bytes),
  };
}

export async function sendTelegramJsonDocument(params: {
  botToken: string;
  chatId: string;
  jsonContent: string;
  filename?: string;
  caption?: string;
}): Promise<void> {
  const form = new FormData();
  form.append('chat_id', params.chatId);
  if (params.caption?.trim()) {
    form.append('caption', params.caption.trim().slice(0, 1000));
    form.append('parse_mode', 'HTML');
  }
  form.append(
    'document',
    new Blob([params.jsonContent], { type: 'application/json' }),
    params.filename || 'image-analysis.json'
  );

  const url = `${TELEGRAM_API_BASE}/bot${encodeURIComponent(params.botToken)}/sendDocument`;
  const res = await fetch(url, {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(12_000),
  });
  const data = (await res.json().catch(() => null)) as { ok?: boolean; description?: string } | null;
  if (!res.ok || !data?.ok) {
    throw new Error(data?.description || `Telegram could not send .json file (HTTP ${res.status}).`);
  }
}
