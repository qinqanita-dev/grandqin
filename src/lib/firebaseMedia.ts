import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytesResumable,
} from 'firebase/storage';
import {
  FIREBASE_STORAGE_BUCKET,
  HAS_FIRESTORE,
  OperationType,
  auth,
  db,
  handleFirestoreError,
  storage,
} from '../firebase';
import type { MediaAssetRecord, MediaCategory, PublicHubData } from '../types';
import {
  sanitizeBlueprintId,
  sanitizeHubConfigForFirestore,
  validateMediaAssetPayload,
} from './firebaseValidation';
import {
  dataUrlToBlobUrl,
  fileToDataUrl,
  optimizeImageToDataUrl,
  splitDataUrlPayload,
} from './imageOptimize';

const PUBLIC_HUB_DOC_PATH = 'hub/public';
const FIRESTORE_VIDEO_FALLBACK_MAX_BYTES = 8 * 1024 * 1024; // 8 MB max chunked fallback in Firestore

let storageAvailabilityPromise: Promise<boolean> | null = null;
const resolvedMediaCache = new Map<string, string>();
const pendingMediaResolutions = new Map<string, Promise<string>>();

export class VideoTooLargeForFirestoreError extends Error {
  constructor() {
    super(
      'Video melebihi 8 MB sementara Firebase Storage belum aktif di proyek ini.'
    );
    this.name = 'VideoTooLargeForFirestoreError';
  }
}

export async function isFirebaseStorageBucketAvailable(): Promise<boolean> {
  if (!FIREBASE_STORAGE_BUCKET) return false;
  if (storageAvailabilityPromise) return storageAvailabilityPromise;

  storageAvailabilityPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const res = await fetch(
        `https://firebasestorage.googleapis.com/v0/b/${encodeURIComponent(
          FIREBASE_STORAGE_BUCKET
        )}/o?maxResults=1`,
        { method: 'GET', signal: controller.signal }
      );
      // 200 or 401/403 means bucket exists; 404 means Storage is not initialized in Firebase Console
      return res.status !== 404;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();

  return storageAvailabilityPromise;
}

export function resetStorageBucketCheckCache(): void {
  storageAvailabilityPromise = null;
}

export function getCachedResolvedMediaUrl(rawUrl: string): string | null {
  if (!rawUrl || !rawUrl.startsWith('/media-db/')) return null;
  return resolvedMediaCache.get(rawUrl) ?? null;
}

export function primeResolvedMediaUrl(
  mediaDbUrl: string,
  resolvedDataOrBlobUrl: string
): void {
  if (mediaDbUrl.startsWith('/media-db/') && resolvedDataOrBlobUrl) {
    resolvedMediaCache.set(mediaDbUrl, resolvedDataOrBlobUrl);
  }
}

export async function resolveMediaUrl(rawUrl: string): Promise<string> {
  const url = (rawUrl || '').trim();
  if (!url) return '';
  if (!url.startsWith('/media-db/')) return url;

  const cached = resolvedMediaCache.get(url);
  if (cached) return cached;

  const existingPromise = pendingMediaResolutions.get(url);
  if (existingPromise) return existingPromise;

  const assetId = url.slice('/media-db/'.length).split('?')[0];
  if (!assetId) return '';

  const promise = (async () => {
    try {
      const blobSnap = await getDoc(doc(db, 'mediaBlobs', assetId));
      if (!blobSnap.exists()) return '';
      const blobData = blobSnap.data() as {
        contentType?: string;
        chunkCount?: number;
        dataUrl?: string;
      };

      const chunkCount = Number(blobData.chunkCount || 0);
      let fullDataUrl = blobData.dataUrl || '';

      if (chunkCount > 0) {
        const chunkSnaps = await Promise.all(
          Array.from({ length: chunkCount }, (_, idx) =>
            getDoc(doc(db, 'mediaBlobs', assetId, 'chunks', String(idx)))
          )
        );
        const parts: string[] = [];
        for (const cSnap of chunkSnaps) {
          if (!cSnap.exists()) return '';
          const cData = cSnap.data() as { chunkData?: string };
          if (!cData.chunkData) return '';
          parts.push(cData.chunkData);
        }
        const mime = blobData.contentType || 'application/octet-stream';
        fullDataUrl = `data:${mime};base64,${parts.join('')}`;
      }

      if (!fullDataUrl) return '';
      const finalUrl =
        fullDataUrl.length > 250_000
          ? dataUrlToBlobUrl(fullDataUrl)
          : fullDataUrl;
      resolvedMediaCache.set(url, finalUrl);
      return finalUrl;
    } catch {
      return '';
    } finally {
      pendingMediaResolutions.delete(url);
    }
  })();

  pendingMediaResolutions.set(url, promise);
  return promise;
}

export async function loadPublicHubFromFirestore(options?: {
  includeInactive?: boolean;
}): Promise<PublicHubData | null> {
  if (!HAS_FIRESTORE) return null;
  const includeInactive = Boolean(options?.includeInactive);
  try {
    const snap = await getDoc(doc(db, 'hub', 'public'));
    if (!snap.exists()) {
      return null;
    }
    const raw = snap.data() as Partial<PublicHubData>;
    if (!raw.profile || !raw.background) {
      return null;
    }
    const rawRoomView = raw.roomView;
    const roomView = rawRoomView
      ? {
          ...rawRoomView,
          videos: Array.isArray(rawRoomView.videos)
            ? [...rawRoomView.videos]
                .filter((v) => (includeInactive ? true : v.active))
                .sort((a, b) => a.order - b.order)
            : [],
        }
      : undefined;

    return {
      profile: raw.profile,
      background: raw.background,
      sections: Array.isArray(raw.sections)
        ? [...raw.sections].sort((a, b) => a.order - b.order)
        : [],
      links: Array.isArray(raw.links)
        ? [...raw.links]
            .filter((l) => (includeInactive ? true : l.active))
            .sort((a, b) => a.order - b.order)
        : [],
      socialLinks: Array.isArray(raw.socialLinks)
        ? [...raw.socialLinks]
            .filter((s) => (includeInactive ? true : s.active))
            .sort((a, b) => a.order - b.order)
        : [],
      ...(roomView ? { roomView } : {}),
    };
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.toLowerCase().includes('insufficient permissions')
    ) {
      handleFirestoreError(error, OperationType.GET, PUBLIC_HUB_DOC_PATH);
    }
    return null;
  }
}

export async function savePublicHubToFirestore(
  hubData: PublicHubData
): Promise<boolean> {
  if (!HAS_FIRESTORE) return false;
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return false;
  }

  const sanitized = sanitizeHubConfigForFirestore(hubData, user.uid);
  try {
    await setDoc(doc(db, 'hub', 'public'), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, PUBLIC_HUB_DOC_PATH);
  }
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

export function formatFirebaseMediaError(error: unknown): {
  message: string;
  isStorageRuleIssue: boolean;
} {
  const raw = error instanceof Error ? error.message : String(error);
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';

  if (
    code === 'storage/unauthorized' ||
    raw.includes('storage/unauthorized') ||
    raw.includes('User does not have permission')
  ) {
    return {
      message:
        'Firebase Storage belum mengizinkan unggahan. Periksa Rules Firebase Storage di Firebase Console.',
      isStorageRuleIssue: true,
    };
  }

  if (
    code === 'storage/bucket-not-found' ||
    code === 'storage/project-not-found' ||
    raw.includes('storage/unknown') ||
    raw.includes('CORS')
  ) {
    return {
      message:
        'Firebase Storage belum diaktifkan di Firebase Console. Gambar tetap dapat disimpan ke Firestore.',
      isStorageRuleIssue: true,
    };
  }

  if (raw.includes('insufficient permissions') || raw.includes('PERMISSION_DENIED')) {
    return {
      message:
        'Akun Google Anda belum memiliki izin admin Firestore (gunakan akun qin.qanita@gmail.com yang terverifikasi).',
      isStorageRuleIssue: false,
    };
  }

  return {
    message: raw || 'Gagal mengunggah media ke Firebase.',
    isStorageRuleIssue: false,
  };
}

async function saveMediaToFirestoreBlob(params: {
  assetId: string;
  file: File;
  kind: 'image' | 'video';
  category: MediaCategory;
  uid: string;
  onProgress?: (percent: number) => void;
}): Promise<MediaAssetRecord> {
  const { assetId, file, kind, category, uid, onProgress } = params;

  let dataUrl = '';
  let contentType = file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg');
  let approxBytes = file.size;

  if (kind === 'image') {
    onProgress?.(20);
    const optimized = await optimizeImageToDataUrl(file, category);
    dataUrl = optimized.dataUrl;
    contentType = optimized.contentType;
    approxBytes = optimized.approxBytes;
    onProgress?.(55);
  } else {
    if (file.size > FIRESTORE_VIDEO_FALLBACK_MAX_BYTES) {
      throw new VideoTooLargeForFirestoreError();
    }
    onProgress?.(20);
    dataUrl = await fileToDataUrl(file);
    onProgress?.(45);
  }

  const inlineAllowed = dataUrl.length <= 850_000;
  const chunks = inlineAllowed ? [] : splitDataUrlPayload(dataUrl, 500_000);
  if (chunks.length > 30) {
    throw new VideoTooLargeForFirestoreError();
  }

  const blobDocPath = `mediaBlobs/${assetId}`;
  try {
    await setDoc(doc(db, 'mediaBlobs', assetId), {
      id: assetId,
      contentType,
      sizeBytes: approxBytes,
      chunkCount: chunks.length,
      dataUrl: inlineAllowed ? dataUrl : '',
      uploadedBy: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, blobDocPath);
  }

  for (let i = 0; i < chunks.length; i += 1) {
    const chunkPath = `mediaBlobs/${assetId}/chunks/${i}`;
    try {
      await setDoc(doc(db, 'mediaBlobs', assetId, 'chunks', String(i)), {
        assetId,
        index: i,
        chunkData: chunks[i],
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, chunkPath);
    }
    onProgress?.(55 + Math.round(((i + 1) / chunks.length) * 35));
  }

  const downloadUrl = `/media-db/${assetId}`;
  primeResolvedMediaUrl(
    downloadUrl,
    dataUrl.length > 250_000 ? dataUrlToBlobUrl(dataUrl) : dataUrl
  );

  const payload = validateMediaAssetPayload({
    id: assetId,
    kind,
    category,
    name: file.name || `${category}${getFileExtension(file, kind)}`,
    contentType,
    sizeBytes: approxBytes,
    storagePath: `firestore/mediaBlobs/${assetId}`,
    downloadUrl,
    uploadedBy: uid,
  });

  const assetDocPath = `mediaAssets/${payload.id}`;
  try {
    await setDoc(doc(db, 'mediaAssets', payload.id), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, assetDocPath);
  }

  onProgress?.(100);
  return payload;
}

export async function uploadMediaToFirebaseStorage(params: {
  file: File;
  kind: 'image' | 'video';
  category: MediaCategory;
  onProgress?: (percent: number) => void;
}): Promise<MediaAssetRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'Silakan hubungkan akun Google Admin Firebase terlebih dahulu.'
    );
  }

  const { file, kind, category, onProgress } = params;
  const maxBytes = kind === 'video' ? 80 * 1024 * 1024 : 15 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error(
      kind === 'video'
        ? 'Ukuran video maksimal 80 MB.'
        : 'Ukuran gambar maksimal 15 MB.'
    );
  }

  const assetId = sanitizeBlueprintId(
    `${kind}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    kind
  );
  const ext = getFileExtension(file, kind);
  const folder = kind === 'video' ? 'videos' : 'images';
  const storagePath = `hotel-media/${folder}/${assetId}${ext}`;

  const bucketReady = await isFirebaseStorageBucketAvailable();
  if (bucketReady) {
    try {
      const storageRef = ref(storage, storagePath);
      const downloadUrl = await new Promise<string>((resolve, reject) => {
        const task = uploadBytesResumable(storageRef, file, {
          contentType:
            file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
          cacheControl: 'public, max-age=31536000',
        });

        task.on(
          'state_changed',
          (snapshot) => {
            if (snapshot.totalBytes > 0 && onProgress) {
              const pct = Math.round(
                (snapshot.bytesTransferred / snapshot.totalBytes) * 100
              );
              onProgress(pct);
            }
          },
          (err) => reject(err),
          () => {
            getDownloadURL(task.snapshot.ref).then(resolve).catch(reject);
          }
        );
      });

      const payload = validateMediaAssetPayload({
        id: assetId,
        kind,
        category,
        name: file.name || `${category}${ext}`,
        contentType:
          file.type || (kind === 'video' ? 'video/mp4' : 'image/jpeg'),
        sizeBytes: file.size,
        storagePath,
        downloadUrl,
        uploadedBy: user.uid,
      });

      const docPath = `mediaAssets/${payload.id}`;
      try {
        await setDoc(doc(db, 'mediaAssets', payload.id), {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, docPath);
      }

      return payload;
    } catch (storageErr) {
      const parsed = formatFirebaseMediaError(storageErr);
      if (!parsed.isStorageRuleIssue) {
        throw storageErr;
      }
      // Mark Storage unavailable for this session and fall back to Firestore blob storage
      storageAvailabilityPromise = Promise.resolve(false);
    }
  }

  return saveMediaToFirestoreBlob({
    assetId,
    file,
    kind,
    category,
    uid: user.uid,
    onProgress,
  });
}

export async function deleteMediaAssetFromFirebase(
  asset: MediaAssetRecord
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autentikasi Google Admin Firebase diperlukan.');
  }

  if (
    asset.storagePath &&
    asset.storagePath.startsWith('firestore/mediaBlobs/')
  ) {
    const blobRef = doc(db, 'mediaBlobs', asset.id);
    try {
      const snap = await getDoc(blobRef);
      if (snap.exists()) {
        const chunkCount = Number((snap.data() as { chunkCount?: number }).chunkCount || 0);
        for (let i = 0; i < chunkCount; i += 1) {
          await deleteDoc(doc(db, 'mediaBlobs', asset.id, 'chunks', String(i)));
        }
        await deleteDoc(blobRef);
      }
      resolvedMediaCache.delete(`/media-db/${asset.id}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `mediaBlobs/${asset.id}`);
    }
  } else if (asset.storagePath) {
    try {
      await deleteObject(ref(storage, asset.storagePath));
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code || '')
          : '';
      if (code !== 'storage/object-not-found') {
        throw err;
      }
    }
  }

  const docPath = `mediaAssets/${asset.id}`;
  try {
    await deleteDoc(doc(db, 'mediaAssets', asset.id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export function subscribeMediaAssets(
  onUpdate: (assets: MediaAssetRecord[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  if (!HAS_FIRESTORE) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'mediaAssets'),
    orderBy('createdAt', 'desc')
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list: MediaAssetRecord[] = snapshot.docs.map(
        (d) => d.data() as MediaAssetRecord
      );
      onUpdate(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'mediaAssets');
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export function isFirebaseMediaUrl(url: string | undefined | null): boolean {
  if (!url) return false;
  return (
    url.startsWith('/media-db/') ||
    url.startsWith('https://firebasestorage.googleapis.com/') ||
    url.startsWith('https://storage.googleapis.com/')
  );
}

export async function migrateUrlToFirebaseStorage(params: {
  url: string;
  kind: 'image' | 'video';
  category: MediaCategory;
  name: string;
}): Promise<MediaAssetRecord> {
  const res = await fetch(params.url);
  if (!res.ok) {
    throw new Error(`Gagal membaca media sumber (${res.status}).`);
  }
  const blob = await res.blob();
  const contentType =
    blob.type || (params.kind === 'video' ? 'video/mp4' : 'image/jpeg');
  const file = new File([blob], params.name, { type: contentType });
  return uploadMediaToFirebaseStorage({
    file,
    kind: params.kind,
    category: params.category,
  });
}
