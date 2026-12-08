import type { MediaAssetRecord, MediaCategory } from '../types';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const HOTEL_MEDIA_FOLDER_NAME = 'Grand Qin Hotel Media';

let cachedFolderId: string | null = null;

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  createdTime?: string;
  appProperties?: {
    app?: string;
    kind?: string;
    category?: string;
  };
}

export class DriveAuthExpiredError extends Error {
  constructor() {
    super(
      'Sesi Google Drive telah berakhir. Klik tombol "Hubungkan Google Drive" untuk menyambungkan ulang.'
    );
    this.name = 'DriveAuthExpiredError';
  }
}

export function isGoogleDriveMediaUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return (
    url.startsWith('/api/drive/media/') ||
    url.includes('drive.google.com/') ||
    url.includes('drive.usercontent.google.com/')
  );
}

export function getDriveProxyUrl(fileId: string): string {
  return `/api/drive/media/${encodeURIComponent(fileId)}`;
}

function getFileExtension(file: File, kind: 'image' | 'video'): string {
  const nameExt = file.name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (kind === 'video') {
    if (file.type === 'video/webm' || nameExt === 'webm') return '.webm';
    if (file.type === 'video/quicktime' || nameExt === 'mov') return '.mov';
    return '.mp4';
  }
  if (file.type === 'image/png' || nameExt === 'png') return '.png';
  if (file.type === 'image/webp' || nameExt === 'webp') return '.webp';
  return '.jpg';
}

function getResolvedMimeType(file: File, kind: 'image' | 'video'): string {
  if (file.type) return file.type;
  const ext = getFileExtension(file, kind);
  if (kind === 'video') {
    if (ext === '.webm') return 'video/webm';
    if (ext === '.mov') return 'video/quicktime';
    return 'video/mp4';
  }
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

async function parseDriveErrorResponse(res: Response): Promise<Error> {
  if (res.status === 401) {
    cachedFolderId = null;
    return new DriveAuthExpiredError();
  }
  try {
    const json = (await res.json()) as {
      error?: { message?: string; status?: string };
    };
    const msg = json?.error?.message || `Google Drive error (${res.status}).`;
    return new Error(msg);
  } catch {
    return new Error(`Google Drive error (${res.status}).`);
  }
}

async function ensureHotelMediaFolder(accessToken: string): Promise<string> {
  if (cachedFolderId) {
    return cachedFolderId;
  }

  const query = `name='${HOTEL_MEDIA_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`;
  const searchUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    query
  )}&fields=files(id,name)&spaces=drive&pageSize=1`;

  const searchRes = await fetch(searchUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchRes.ok) {
    throw await parseDriveErrorResponse(searchRes);
  }
  const searchJson = (await searchRes.json()) as {
    files?: Array<{ id: string; name: string }>;
  };
  if (searchJson.files && searchJson.files.length > 0 && searchJson.files[0].id) {
    cachedFolderId = searchJson.files[0].id;
    return cachedFolderId;
  }

  const createRes = await fetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      name: HOTEL_MEDIA_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw await parseDriveErrorResponse(createRes);
  }
  const created = (await createRes.json()) as { id: string };
  cachedFolderId = created.id;
  return created.id;
}

async function makeDriveFilePublic(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    }
  );
  if (!res.ok) {
    throw await parseDriveErrorResponse(res);
  }
}

function uploadBlobWithProgress(
  uploadUrl: string,
  file: Blob,
  contentType: string,
  onProgress?: (percent: number) => void
): Promise<DriveFileItem> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', contentType);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const pct = Math.min(94, Math.max(5, Math.round((event.loaded / event.total) * 94)));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as DriveFileItem;
          resolve(parsed);
        } catch {
          reject(new Error('Respons Google Drive tidak dapat dibaca.'));
        }
      } else if (xhr.status === 401) {
        reject(new DriveAuthExpiredError());
      } else {
        reject(new Error(`Gagal mengunggah ke Google Drive (${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Koneksi terputus saat mengunggah ke Google Drive.'));
    };

    xhr.send(file);
  });
}

function mapDriveFileToMediaAsset(file: DriveFileItem): MediaAssetRecord {
  const mime = file.mimeType || 'image/jpeg';
  const kind: 'image' | 'video' = mime.startsWith('video/') ? 'video' : 'image';
  const validCategories = new Set<MediaCategory>([
    'avatar',
    'brandLogo',
    'bgImage',
    'bgVideo',
    'linkThumb',
    'socialIcon',
    'other',
  ]);
  const rawCategory = file.appProperties?.category as MediaCategory | undefined;
  const category: MediaCategory =
    rawCategory && validCategories.has(rawCategory) ? rawCategory : 'other';

  return {
    id: file.id,
    kind,
    category,
    name: file.name,
    contentType: mime,
    sizeBytes: Number(file.size || 0),
    storagePath: `gdrive://${file.id}`,
    downloadUrl: getDriveProxyUrl(file.id),
    uploadedBy: 'google-drive',
    createdAt: file.createdTime,
  };
}

export async function uploadMediaToGoogleDrive(params: {
  accessToken: string;
  file: File;
  kind: 'image' | 'video';
  category: MediaCategory;
  onProgress?: (percent: number) => void;
}): Promise<MediaAssetRecord> {
  const { accessToken, file, kind, category, onProgress } = params;
  const maxBytes = kind === 'video' ? 80 * 1024 * 1024 : 15 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      kind === 'video'
        ? 'Ukuran video maksimal 80 MB.'
        : 'Ukuran gambar maksimal 15 MB.'
    );
  }

  onProgress?.(2);
  const folderId = await ensureHotelMediaFolder(accessToken);
  const contentType = getResolvedMimeType(file, kind);
  const ext = getFileExtension(file, kind);
  const safeName = file.name?.trim() || `${category}-${Date.now()}${ext}`;

  const initRes = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,size,createdTime,appProperties`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: safeName,
        parents: [folderId],
        appProperties: {
          app: 'grand-qin-hub',
          kind,
          category,
        },
      }),
    }
  );

  if (!initRes.ok) {
    throw await parseDriveErrorResponse(initRes);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive tidak mengembalikan sesi unggahan.');
  }

  const uploaded = await uploadBlobWithProgress(
    uploadUrl,
    file,
    contentType,
    onProgress
  );

  const uploadedSize = Number(uploaded.size || 0);
  if (uploadedSize > 0 && uploadedSize !== file.size) {
    await deleteGoogleDriveMediaAsset(accessToken, uploaded.id).catch(() => {});
    throw new Error(
      'File video terpotong saat diunggah ke Google Drive. Silakan coba unggah ulang.'
    );
  }

  await makeDriveFilePublic(accessToken, uploaded.id);
  onProgress?.(100);

  return mapDriveFileToMediaAsset({
    ...uploaded,
    mimeType: uploaded.mimeType || contentType,
    size: uploaded.size || String(file.size),
    appProperties: {
      app: 'grand-qin-hub',
      kind,
      category,
      ...uploaded.appProperties,
    },
  });
}

export async function listGoogleDriveMediaAssets(
  accessToken: string
): Promise<MediaAssetRecord[]> {
  const query =
    "trashed=false and mimeType!='application/vnd.google-apps.folder'";
  const url = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
    query
  )}&orderBy=createdTime desc&pageSize=100&fields=files(id,name,mimeType,size,createdTime,appProperties)`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw await parseDriveErrorResponse(res);
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return (data.files || [])
    .filter(
      (f) =>
        f.mimeType?.startsWith('image/') || f.mimeType?.startsWith('video/')
    )
    .map(mapDriveFileToMediaAsset);
}

export async function deleteGoogleDriveMediaAsset(
  accessToken: string,
  fileId: string
): Promise<void> {
  const res = await fetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (res.status === 404) return;
  if (!res.ok) {
    throw await parseDriveErrorResponse(res);
  }
}

async function fetchCompleteBlob(url: string): Promise<Blob> {
  const firstRes = await fetch(url);
  if (!firstRes.ok && firstRes.status !== 206) {
    throw new Error(`Gagal membaca file sumber (${firstRes.status}).`);
  }

  const contentType = firstRes.headers.get('content-type') || '';
  if (firstRes.status !== 206) {
    return firstRes.blob();
  }

  const rangeMatch = (firstRes.headers.get('content-range') || '').match(
    /^bytes\s+(\d+)-(\d+)\/(\d+)$/i
  );
  const firstChunk = await firstRes.blob();
  if (!rangeMatch) {
    return firstChunk;
  }

  let nextOffset = Number.parseInt(rangeMatch[2], 10) + 1;
  const totalBytes = Number.parseInt(rangeMatch[3], 10);
  if (!Number.isFinite(totalBytes) || nextOffset >= totalBytes) {
    return firstChunk;
  }

  const chunks: Blob[] = [firstChunk];
  while (nextOffset < totalBytes) {
    const partRes = await fetch(url, {
      headers: { Range: `bytes=${nextOffset}-` },
    });
    if (!partRes.ok && partRes.status !== 206) {
      throw new Error(`Gagal mengunduh lanjutan file (${partRes.status}).`);
    }
    const partBlob = await partRes.blob();
    if (partBlob.size === 0) {
      throw new Error('File sumber terputus sebelum selesai diunduh.');
    }
    chunks.push(partBlob);
    nextOffset += partBlob.size;
  }

  return new Blob(chunks, { type: contentType || firstChunk.type });
}

export async function migrateUrlToGoogleDrive(params: {
  accessToken: string;
  url: string;
  kind: 'image' | 'video';
  category: MediaCategory;
  name: string;
}): Promise<MediaAssetRecord> {
  const blob = await fetchCompleteBlob(params.url);
  const contentType =
    blob.type || (params.kind === 'video' ? 'video/mp4' : 'image/jpeg');
  const file = new File([blob], params.name, { type: contentType });
  return uploadMediaToGoogleDrive({
    accessToken: params.accessToken,
    file,
    kind: params.kind,
    category: params.category,
  });
}

export function formatGoogleDriveError(error: unknown): {
  message: string;
  isAuthExpired: boolean;
} {
  if (error instanceof DriveAuthExpiredError) {
    return { message: error.message, isAuthExpired: true };
  }
  const msg = error instanceof Error ? error.message : String(error);
  const lower = msg.toLowerCase();
  if (
    lower.includes('invalid credentials') ||
    lower.includes('401') ||
    lower.includes('unauthenticated')
  ) {
    return {
      message:
        'Sesi Google Drive telah berakhir. Klik "Hubungkan Google Drive" untuk menyambungkan ulang.',
      isAuthExpired: true,
    };
  }
  if (lower.includes('insufficient') || lower.includes('permission')) {
    return {
      message:
        'Aplikasi belum mendapat izin akses file Google Drive. Silakan klik "Hubungkan Google Drive" dan centang izin Google Drive.',
      isAuthExpired: true,
    };
  }
  return {
    message: msg || 'Terjadi kesalahan saat memproses media Google Drive.',
    isAuthExpired: false,
  };
}
