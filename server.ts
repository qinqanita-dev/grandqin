import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebReadableStream } from 'node:stream/web';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import {
  UPLOADS_DIR,
  ensureDataDirs,
  hashPasscode,
  loadStore,
  resolveUploadFilePath,
  sanitizeUrl,
  saveStore,
  verifyPasscode,
  type BackgroundSettings,
  type HotelLinkItem,
  type HotelProfile,
  type LinkSection,
  type RoomViewConfig,
  type SocialLogoItem,
  type SocialPresetIcon,
} from './server/store.ts';

dotenv.config();
ensureDataDirs();
loadStore();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

app.use(express.json({ limit: '2mb' }));

const ALLOWED_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || 'qin.qanita@gmail.com'
)
  .trim()
  .toLowerCase();

function readFirebaseWebApiKey(): string | null {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      apiKey?: unknown;
    };
    return typeof raw.apiKey === 'string' && raw.apiKey.trim()
      ? raw.apiKey.trim()
      : null;
  } catch {
    return null;
  }
}

const FIREBASE_WEB_API_KEY = readFirebaseWebApiKey();

// Short-lived cache for verified Firebase ID tokens (max 5 minutes)
const verifiedIdTokenCache = new Map<
  string,
  { email: string; emailVerified: boolean; expiresAt: number }
>();

async function verifyFirebaseIdTokenEmail(
  idToken: string
): Promise<{ email: string; emailVerified: boolean } | null> {
  const token = idToken.trim();
  if (!token || token.length < 40 || !FIREBASE_WEB_API_KEY) {
    return null;
  }
  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const cached = verifiedIdTokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { email: cached.email, emailVerified: cached.emailVerified };
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(
        FIREBASE_WEB_API_KEY
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: token }),
      }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    };
    const user = json.users?.[0];
    if (!user?.email) return null;
    const record = {
      email: user.email.trim().toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
    };
    verifiedIdTokenCache.set(cacheKey, {
      ...record,
      expiresAt: Date.now() + 5 * 60 * 1000,
    });
    if (verifiedIdTokenCache.size > 100) {
      const oldestKey = verifiedIdTokenCache.keys().next().value;
      if (oldestKey) verifiedIdTokenCache.delete(oldestKey);
    }
    return record;
  } catch {
    return null;
  }
}

function isAuthorizedAdminEmail(email: string, emailVerified: boolean): boolean {
  return emailVerified && email.trim().toLowerCase() === ALLOWED_ADMIN_EMAIL;
}

// Signed Bearer token helpers (HMAC-SHA256)
function createSessionToken(adminEmail = ALLOWED_ADMIN_EMAIL): string {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      email: adminEmail.trim().toLowerCase(),
      exp: Date.now() + 1000 * 60 * 60 * 12, // 12 hours
      nonce: crypto.randomBytes(8).toString('hex'),
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const decoded = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { exp?: number; role?: string; email?: string };
    return (
      decoded.role === 'admin' &&
      typeof decoded.email === 'string' &&
      decoded.email.toLowerCase() === ALLOWED_ADMIN_EMAIL &&
      typeof decoded.exp === 'number' &&
      decoded.exp > Date.now()
    );
  } catch {
    return false;
  }
}

// Simple in-memory rate limit for admin login attempts
const loginAttempts = new Map<string, { count: number; resetAt: number }>();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;

function getClientIpKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const token = auth.slice('Bearer '.length).trim();
  if (!verifySessionToken(token)) {
    res.status(401).json({ error: 'Session expired or invalid' });
    return;
  }

  // If the client also provides a Firebase ID token, verify it belongs to the authorized admin email
  const firebaseIdToken = req.headers['x-firebase-id-token'];
  if (typeof firebaseIdToken === 'string' && firebaseIdToken.trim()) {
    const verified = await verifyFirebaseIdTokenEmail(firebaseIdToken);
    if (!verified || !isAuthorizedAdminEmail(verified.email, verified.emailVerified)) {
      res.status(403).json({
        error: 'Akses ditolak. Akun Google tidak memiliki izin admin.',
      });
      return;
    }
  }

  next();
}

// Safe file serving for uploaded media with path confinement and 4MB video range streaming
const VIDEO_CONTENT_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
};

app.get('/uploads/:filename', (req, res) => {
  const resolved = resolveUploadFilePath(req.params.filename || '');
  if (!resolved) {
    res.status(404).json({ error: 'File not found' });
    return;
  }

  const filename = path.basename(resolved);

  const ext = path.extname(filename).toLowerCase();
  const videoContentType = VIDEO_CONTENT_TYPES[ext];

  if (videoContentType) {
    const stat = fs.statSync(resolved);
    const fileSize = stat.size;
    const range = req.headers.range;
    const maxChunk = 4 * 1024 * 1024; // 4 MB per 206 response

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', videoContentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (range && range.startsWith('bytes=')) {
      const parts = range.replace('bytes=', '').split('-');
      const start = Math.max(0, Number.parseInt(parts[0] || '0', 10) || 0);
      const requestedEnd = parts[1] ? Number.parseInt(parts[1], 10) : start + maxChunk - 1;
      const end = Math.min(
        Number.isNaN(requestedEnd) ? start + maxChunk - 1 : requestedEnd,
        start + maxChunk - 1,
        fileSize - 1
      );

      if (start >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(resolved, { start, end }).pipe(res);
      return;
    }

    res.status(200);
    res.setHeader('Content-Length', String(fileSize));
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(resolved).pipe(res);
    return;
  }

  res.sendFile(resolved);
});

// Public Google Drive Media Proxy (supports photos + Range/206 chunked streaming for MP4/WebM videos)
const DRIVE_RANGE_CHUNK_BYTES = 6 * 1024 * 1024; // 6 MB per 206 response (well under proxy limits)

function normalizeDriveRangeHeader(rangeHeader?: string): string | undefined {
  if (!rangeHeader) return undefined;
  const trimmed = rangeHeader.trim();
  const match = trimmed.match(/^bytes=(\d+)-(\d*)$/i);
  if (match) {
    const start = Number.parseInt(match[1], 10);
    if (!Number.isFinite(start) || start < 0) return undefined;
    const maxEnd = start + DRIVE_RANGE_CHUNK_BYTES - 1;
    if (match[2]) {
      const requestedEnd = Number.parseInt(match[2], 10);
      if (!Number.isFinite(requestedEnd) || requestedEnd < start) return undefined;
      return `bytes=${start}-${Math.min(requestedEnd, maxEnd)}`;
    }
    return `bytes=${start}-${maxEnd}`;
  }
  if (/^bytes=-\d+$/i.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

async function fetchDriveDownloadStream(
  fileId: string,
  rangeHeader?: string
): Promise<globalThis.Response> {
  const headers: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (compatible; GrandQinHotelHub/1.0)',
  };
  const normalizedRange = normalizeDriveRangeHeader(rangeHeader);
  if (normalizedRange) {
    headers.Range = normalizedRange;
  }

  const primaryUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
    fileId
  )}&export=download&confirm=t`;
  let upstream = await fetch(primaryUrl, { headers, redirect: 'follow' });

  const ct = (upstream.headers.get('content-type') || '').toLowerCase();
  if (upstream.ok && ct.includes('text/html')) {
    const html = await upstream.text();
    const uuidMatch = html.match(/name="uuid"\s+value="([^"]+)"/i);
    const confirmMatch = html.match(/name="confirm"\s+value="([^"]+)"/i);
    if (uuidMatch?.[1]) {
      const confirmedUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(
        fileId
      )}&export=download&confirm=${encodeURIComponent(
        confirmMatch?.[1] || 't'
      )}&uuid=${encodeURIComponent(uuidMatch[1])}`;
      upstream = await fetch(confirmedUrl, { headers, redirect: 'follow' });
    }
  }

  if (!upstream.ok && upstream.status !== 206 && upstream.status !== 416) {
    const fallbackUrl = `https://drive.google.com/uc?export=download&confirm=t&id=${encodeURIComponent(
      fileId
    )}`;
    const fallbackRes = await fetch(fallbackUrl, { headers, redirect: 'follow' });
    if (fallbackRes.ok || fallbackRes.status === 206 || fallbackRes.status === 416) {
      return fallbackRes;
    }
  }

  return upstream;
}

app.get('/api/drive/media/:fileId', async (req, res) => {
  const fileId = String(req.params.fileId || '').trim();
  if (!/^[a-zA-Z0-9_-]{10,128}$/.test(fileId)) {
    res.status(400).json({ error: 'Invalid Google Drive file ID' });
    return;
  }

  try {
    const rangeHeader =
      typeof req.headers.range === 'string' ? req.headers.range : undefined;
    const upstream = await fetchDriveDownloadStream(fileId, rangeHeader);

    if (upstream.status === 416) {
      const contentRange = upstream.headers.get('content-range');
      if (contentRange) {
        res.setHeader('Content-Range', contentRange);
      }
      await upstream.body?.cancel().catch(() => {});
      res.status(416).end();
      return;
    }

    const contentType = (
      upstream.headers.get('content-type') || 'application/octet-stream'
    ).toLowerCase();

    if ((!upstream.ok && upstream.status !== 206) || contentType.includes('text/html')) {
      await upstream.body?.cancel().catch(() => {});
      res.status(upstream.status === 404 ? 404 : 502).json({
        error: 'Media Google Drive tidak dapat diakses (pastikan izin berbagi file aktif).',
      });
      return;
    }

    res.status(upstream.status === 206 ? 206 : 200);
    res.setHeader(
      'Content-Type',
      upstream.headers.get('content-type') || 'application/octet-stream'
    );
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }
    res.setHeader(
      'Accept-Ranges',
      upstream.headers.get('accept-ranges') || 'bytes'
    );
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (req.method === 'HEAD' || !upstream.body) {
      await upstream.body?.cancel().catch(() => {});
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(
      upstream.body as unknown as NodeWebReadableStream
    );
    req.on('close', () => {
      nodeStream.destroy();
    });
    nodeStream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end();
      } else {
        res.end();
      }
    });
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) {
      res.status(502).json({ error: 'Gagal memuat media dari Google Drive.' });
    }
  }
});

// Multer setup for Video uploads (MP4, WebM, MOV, M4V)
const VIDEO_MIME_EXT: Record<string, string> = {
  'video/mp4': '.mp4',
  'video/x-m4v': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const ALLOWED_VIDEO_EXT: Record<string, string> = {
  '.mp4': '.mp4',
  '.m4v': '.mp4',
  '.webm': '.webm',
  '.mov': '.mov',
};

function resolveVideoExt(mimetype: string, originalName: string): string | null {
  if (VIDEO_MIME_EXT[mimetype]) return VIDEO_MIME_EXT[mimetype];
  const ext = path.extname(originalName || '').toLowerCase();
  return ALLOWED_VIDEO_EXT[ext] ?? null;
}

const IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureDataDirs();
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = resolveVideoExt(file.mimetype, file.originalname) || '.mp4';
      cb(null, `bg-video-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 80 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (resolveVideoExt(file.mimetype, file.originalname)) {
      cb(null, true);
    } else {
      cb(new Error('Format video harus MP4, WebM, atau MOV.'));
    }
  },
});

const imageUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      ensureDataDirs();
      cb(null, UPLOADS_DIR);
    },
    filename: (_req, file, cb) => {
      const ext = IMAGE_MIME_EXT[file.mimetype] || '.jpg';
      cb(null, `media-img-${crypto.randomUUID()}${ext}`);
    },
  }),
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (IMAGE_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Format gambar harus JPG, PNG, atau WebP.'));
    }
  },
});

// Public API Routes
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/public', (_req, res) => {
  const store = loadStore();
  const sections = [...store.sections].sort((a, b) => a.order - b.order);
  const links = [...store.links]
    .filter((l) => l.active)
    .sort((a, b) => a.order - b.order);
  const socialLinks = [...store.socialLinks]
    .filter((s) => s.active)
    .sort((a, b) => a.order - b.order);
  const roomVideos = [...store.roomView.videos]
    .filter((v) => v.active)
    .sort((a, b) => a.order - b.order);
  res.json({
    profile: store.profile,
    background: store.background,
    sections,
    links,
    socialLinks,
    roomView: {
      ...store.roomView,
      videos: roomVideos,
    },
  });
});

app.post('/api/analytics/view', (_req, res) => {
  const store = loadStore();
  store.pageViews += 1;
  saveStore(store);
  res.json({ pageViews: store.pageViews });
});

app.post('/api/links/:id/click', (req, res) => {
  const linkId = String(req.params.id || '');
  const store = loadStore();
  const target = store.links.find((l) => l.id === linkId);
  if (!target) {
    res.status(404).json({ error: 'Link not found' });
    return;
  }
  target.clicks += 1;
  target.lastClickedAt = new Date().toISOString();
  saveStore(store);
  res.json({ id: target.id, clicks: target.clicks });
});

app.post('/api/social/:id/click', (req, res) => {
  const socialId = String(req.params.id || '');
  const store = loadStore();
  const target = store.socialLinks.find((s) => s.id === socialId);
  if (!target) {
    res.status(404).json({ error: 'Social logo not found' });
    return;
  }
  target.clicks += 1;
  saveStore(store);
  res.json({ id: target.id, clicks: target.clicks });
});

app.post('/api/subscribe', (req, res) => {
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) || rawEmail.length > 160) {
    res.status(400).json({ error: 'Alamat email tidak valid.' });
    return;
  }
  const store = loadStore();
  const exists = store.subscribers.some((s) => s.email === rawEmail);
  if (!exists) {
    store.subscribers.unshift({
      id: crypto.randomUUID(),
      email: rawEmail,
      createdAt: new Date().toISOString(),
    });
    saveStore(store);
  }
  res.json({ ok: true, alreadySubscribed: exists });
});

// Admin Authentication & Protected Routes
app.post('/api/admin/login', (req, res) => {
  const ipKey = getClientIpKey(req);
  const attempt = loginAttempts.get(ipKey);
  if (attempt && attempt.resetAt > Date.now() && attempt.count >= LOGIN_MAX_FAILURES) {
    res.status(429).json({
      error: 'Terlalu banyak percobaan login. Silakan coba lagi beberapa menit lagi.',
    });
    return;
  }

  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Masukkan passcode admin.' });
    return;
  }
  const store = loadStore();
  if (
    !verifyPasscode(
      passcode,
      store.adminPasscodeHash,
      Boolean(store.passcodeCustomized)
    )
  ) {
    const nextCount =
      attempt && attempt.resetAt > Date.now() ? attempt.count + 1 : 1;
    loginAttempts.set(ipKey, {
      count: nextCount,
      resetAt:
        attempt && attempt.resetAt > Date.now()
          ? attempt.resetAt
          : Date.now() + LOGIN_WINDOW_MS,
    });
    res.status(401).json({ error: 'Passcode salah.' });
    return;
  }
  loginAttempts.delete(ipKey);
  const token = createSessionToken(ALLOWED_ADMIN_EMAIL);
  res.json({ token, adminEmail: ALLOWED_ADMIN_EMAIL });
});

app.get('/api/admin/auth/status', requireAdmin, (_req, res) => {
  res.json({ authorized: true, adminEmail: ALLOWED_ADMIN_EMAIL });
});

app.get('/api/admin/state', requireAdmin, (_req, res) => {
  const store = loadStore();
  res.json({
    profile: store.profile,
    background: store.background,
    sections: [...store.sections].sort((a, b) => a.order - b.order),
    links: [...store.links].sort((a, b) => a.order - b.order),
    socialLinks: [...store.socialLinks].sort((a, b) => a.order - b.order),
    roomView: {
      ...store.roomView,
      videos: [...store.roomView.videos].sort((a, b) => a.order - b.order),
    },
    pageViews: store.pageViews,
    subscribers: store.subscribers,
  });
});

app.put('/api/admin/config', requireAdmin, (req, res) => {
  const store = loadStore();
  const body = req.body as {
    profile?: Partial<HotelProfile>;
    background?: Partial<BackgroundSettings>;
    sections?: LinkSection[];
    links?: HotelLinkItem[];
    socialLinks?: SocialLogoItem[];
    roomView?: Partial<RoomViewConfig>;
  };

  if (body.profile) {
    const rawLogoUrl =
      typeof body.profile.brandLogoUrl === 'string'
        ? sanitizeUrl(body.profile.brandLogoUrl)
        : store.profile.brandLogoUrl;
    const cleanLogoUrl = rawLogoUrl === '#' ? '' : rawLogoUrl;
    const nextHeaderMode =
      body.profile.headerMode === 'image' && cleanLogoUrl
        ? 'image'
        : 'text';

    const rawAvatarUrl =
      typeof body.profile.avatarUrl === 'string'
        ? sanitizeUrl(body.profile.avatarUrl)
        : store.profile.avatarUrl;
    const rawPublicDomain =
      typeof body.profile.publicDomain === 'string'
        ? sanitizeUrl(body.profile.publicDomain)
        : store.profile.publicDomain;

    store.profile = {
      headerMode: nextHeaderMode,
      brandLogoUrl: cleanLogoUrl,
      brandPrimary: String(body.profile.brandPrimary ?? store.profile.brandPrimary).slice(0, 60),
      brandSecondary: String(body.profile.brandSecondary ?? store.profile.brandSecondary).slice(0, 60),
      subtitle: String(body.profile.subtitle ?? store.profile.subtitle).slice(0, 120),
      tagline: String(body.profile.tagline ?? store.profile.tagline).slice(0, 280),
      publicDomain: rawPublicDomain === '#' ? '' : rawPublicDomain,
      avatarUrl: rawAvatarUrl === '#' ? '' : rawAvatarUrl,
      hotelAddress: String(body.profile.hotelAddress ?? store.profile.hotelAddress).slice(0, 240),
      hotelPhone: String(body.profile.hotelPhone ?? store.profile.hotelPhone).slice(0, 60),
      hotelEmail: String(body.profile.hotelEmail ?? store.profile.hotelEmail).slice(0, 120),
    };
  }

  if (body.background) {
    const prevVideoUrl = store.background.videoUrl;
    const nextVideoUrl =
      typeof body.background.videoUrl === 'string'
        ? sanitizeUrl(body.background.videoUrl)
        : store.background.videoUrl;
    const nextMode =
      body.background.mode === 'video' && nextVideoUrl && nextVideoUrl !== '#'
        ? 'video'
        : 'image';

    // Remove superseded local video file if cleared or replaced
    if (
      prevVideoUrl &&
      prevVideoUrl.startsWith('/uploads/') &&
      prevVideoUrl !== nextVideoUrl
    ) {
      const oldName = path.basename(prevVideoUrl);
      const oldPath = path.resolve(UPLOADS_DIR, oldName);
      if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
        fs.unlink(oldPath, () => {});
      }
    }

    store.background = {
      mode: nextMode,
      imageUrl: sanitizeUrl(String(body.background.imageUrl ?? store.background.imageUrl)),
      videoUrl: nextVideoUrl === '#' ? '' : nextVideoUrl,
      blurAmount: Math.min(24, Math.max(0, Number(body.background.blurAmount ?? store.background.blurAmount) || 0)),
      overlayOpacity: Math.min(85, Math.max(10, Number(body.background.overlayOpacity ?? store.background.overlayOpacity) || 38)),
    };
  }

  if (Array.isArray(body.sections)) {
    store.sections = body.sections.map((sec, idx) => ({
      id: String(sec.id || `sec-${crypto.randomUUID().slice(0, 8)}`),
      title: String(sec.title ?? '').slice(0, 80),
      order: idx,
    }));
  }

  if (Array.isArray(body.links)) {
    const existingById = new Map(store.links.map((l) => [l.id, l]));
    store.links = body.links.map((link, idx) => {
      const existing = existingById.get(link.id);
      const rawThumb =
        typeof link.thumbnailUrl === 'string' ? sanitizeUrl(link.thumbnailUrl) : '';
      const subLinks = Array.isArray(link.subLinks)
        ? link.subLinks
            .filter((sub) => sub && typeof sub.title === 'string' && sub.title.trim())
            .map((sub) => ({
              id: String(sub.id || `sub-${crypto.randomUUID().slice(0, 8)}`),
              title: String(sub.title).trim().slice(0, 120),
              url: sanitizeUrl(String(sub.url || '#')),
            }))
        : [];
      return {
        id: String(link.id || `link-${crypto.randomUUID().slice(0, 8)}`),
        sectionId: String(link.sectionId || store.sections[0]?.id || 'sec-main'),
        title: String(link.title || 'Untitled Link').slice(0, 120),
        url: sanitizeUrl(String(link.url || '#')),
        thumbnailUrl: rawThumb === '#' ? '' : rawThumb,
        description: String(link.description || '').slice(0, 400),
        active: Boolean(link.active),
        // Preserve server-authoritative click analytics
        clicks: existing ? existing.clicks : 0,
        lastClickedAt: existing ? existing.lastClickedAt : null,
        order: typeof link.order === 'number' ? link.order : idx,
        subLinks,
      };
    });
  }

  if (Array.isArray(body.socialLinks)) {
    const allowedPresets = new Set<SocialPresetIcon>([
      'whatsapp',
      'tiktok',
      'instagram',
      'facebook',
      'email',
      'website',
      'phone',
      'custom',
    ]);
    const existingSocialById = new Map(store.socialLinks.map((s) => [s.id, s]));
    store.socialLinks = body.socialLinks.map((item, idx) => {
      const existing = existingSocialById.get(item.id);
      const rawIconUrl =
        typeof item.iconUrl === 'string' ? sanitizeUrl(item.iconUrl) : '';
      const cleanIconUrl = rawIconUrl === '#' ? '' : rawIconUrl;
      const preset = allowedPresets.has(item.presetIcon)
        ? item.presetIcon
        : 'custom';
      return {
        id: String(item.id || `soc-${crypto.randomUUID().slice(0, 8)}`),
        label: String(item.label || 'Logo').slice(0, 60),
        url: sanitizeUrl(String(item.url || '#')),
        iconUrl: cleanIconUrl,
        presetIcon: cleanIconUrl ? 'custom' : preset,
        active: Boolean(item.active),
        clicks: existing ? existing.clicks : 0,
        order: typeof item.order === 'number' ? item.order : idx,
      };
    });
  }

  if (body.roomView) {
    const rawBooking =
      typeof body.roomView.bookingUrl === 'string'
        ? sanitizeUrl(body.roomView.bookingUrl)
        : store.roomView.bookingUrl;
    const rawWhatsapp =
      typeof body.roomView.whatsappUrl === 'string'
        ? sanitizeUrl(body.roomView.whatsappUrl)
        : store.roomView.whatsappUrl;

    const nextVideos = Array.isArray(body.roomView.videos)
      ? body.roomView.videos.map((v, idx) => {
          const cleanYt =
            typeof v.youtubeUrl === 'string' ? sanitizeUrl(v.youtubeUrl) : '';
          return {
            id: String(v.id || `room-${crypto.randomUUID().slice(0, 8)}`),
            title: String(v.title || `Kamar ${idx + 1}`).trim().slice(0, 100),
            youtubeUrl: cleanYt === '#' ? '' : cleanYt,
            duration: String(v.duration ?? '').trim().slice(0, 16),
            description: String(v.description ?? '').trim().slice(0, 280),
            active: typeof v.active === 'boolean' ? v.active : true,
            order: typeof v.order === 'number' ? v.order : idx,
          };
        })
      : store.roomView.videos;

    store.roomView = {
      pageTitle: String(body.roomView.pageTitle ?? store.roomView.pageTitle)
        .trim()
        .slice(0, 80) || 'Qin Room View',
      playlistTitle: String(
        body.roomView.playlistTitle ?? store.roomView.playlistTitle
      )
        .trim()
        .slice(0, 60) || 'Playlist Kamar',
      subtitle: String(body.roomView.subtitle ?? store.roomView.subtitle)
        .trim()
        .slice(0, 240),
      bookingUrl: rawBooking === '#' ? '' : rawBooking,
      whatsappUrl: rawWhatsapp === '#' ? '' : rawWhatsapp,
      videos: nextVideos,
    };
  }

  saveStore(store, { syncSnapshot: true });
  res.json({
    profile: store.profile,
    background: store.background,
    sections: [...store.sections].sort((a, b) => a.order - b.order),
    links: [...store.links].sort((a, b) => a.order - b.order),
    socialLinks: [...store.socialLinks].sort((a, b) => a.order - b.order),
    roomView: {
      ...store.roomView,
      videos: [...store.roomView.videos].sort((a, b) => a.order - b.order),
    },
    pageViews: store.pageViews,
    subscribers: store.subscribers,
  });
});

app.put('/api/admin/passcode', requireAdmin, (req, res) => {
  const currentPasscode =
    typeof req.body?.currentPasscode === 'string' ? req.body.currentPasscode.trim() : '';
  const newPasscode =
    typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

  if (!currentPasscode) {
    res.status(400).json({ error: 'Masukkan passcode saat ini terlebih dahulu.' });
    return;
  }

  const store = loadStore();
  if (
    !verifyPasscode(
      currentPasscode,
      store.adminPasscodeHash,
      Boolean(store.passcodeCustomized)
    )
  ) {
    res.status(401).json({ error: 'Passcode saat ini salah.' });
    return;
  }

  if (newPasscode.length < 3 || newPasscode.length > 64) {
    res.status(400).json({ error: 'Passcode baru harus 3 hingga 64 karakter.' });
    return;
  }

  store.adminPasscodeHash = hashPasscode(newPasscode);
  store.passcodeCustomized = true;
  saveStore(store, { syncSnapshot: true });

  if (process.env.ADMIN_PASSCODE) {
    delete process.env.ADMIN_PASSCODE;
  }

  res.json({ ok: true });
});

app.post('/api/admin/analytics/reset', requireAdmin, (_req, res) => {
  const store = loadStore();
  store.pageViews = 0;
  store.links = store.links.map((l) => ({
    ...l,
    clicks: 0,
    lastClickedAt: null,
  }));
  store.socialLinks = store.socialLinks.map((s) => ({
    ...s,
    clicks: 0,
  }));
  saveStore(store, { syncSnapshot: true });
  res.json({ ok: true });
});

app.post(
  '/api/admin/upload/video',
  requireAdmin,
  (req, res) => {
    videoUpload.single('video')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Gagal mengunggah video.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Tidak ada file video yang dipilih.' });
        return;
      }
      const url = `/uploads/${req.file.filename}`;
      const store = loadStore();
      const prevVideo = store.background.videoUrl;
      if (prevVideo && prevVideo.startsWith('/uploads/') && prevVideo !== url) {
        const oldPath = path.resolve(UPLOADS_DIR, path.basename(prevVideo));
        if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlink(oldPath, () => {});
        }
      }
      store.background.videoUrl = url;
      store.background.mode = 'video';
      saveStore(store, { syncSnapshot: true });
      res.json({ url, background: store.background });
    });
  }
);

app.post(
  '/api/admin/upload/video-chunk',
  requireAdmin,
  express.raw({ type: 'application/octet-stream', limit: '4mb' }),
  (req, res) => {
    try {
      ensureDataDirs();
      const uploadId = String(req.headers['x-upload-id'] || '');
      const chunkIndex = Number(req.headers['x-chunk-index']);
      const totalChunks = Number(req.headers['x-total-chunks']);
      const rawExt = String(req.headers['x-file-ext'] || '.mp4').toLowerCase();
      const safeExt = ALLOWED_VIDEO_EXT[rawExt];

      if (!/^[a-zA-Z0-9-]{8,64}$/.test(uploadId)) {
        res.status(400).json({ error: 'ID unggahan tidak valid.' });
        return;
      }
      if (!safeExt) {
        res.status(400).json({ error: 'Format video harus MP4, WebM, atau MOV.' });
        return;
      }
      if (
        !Number.isInteger(totalChunks) ||
        totalChunks < 1 ||
        totalChunks > 50 ||
        !Number.isInteger(chunkIndex) ||
        chunkIndex < 0 ||
        chunkIndex >= totalChunks
      ) {
        res.status(400).json({ error: 'Indeks potongan video tidak valid.' });
        return;
      }
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        res.status(400).json({ error: 'Data video kosong.' });
        return;
      }

      const tmpName = `chunk-${uploadId}${safeExt}`;
      const tmpPath = path.resolve(UPLOADS_DIR, tmpName);
      if (!tmpPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      if (chunkIndex === 0) {
        fs.writeFileSync(tmpPath, req.body);
      } else {
        if (!fs.existsSync(tmpPath)) {
          res.status(400).json({ error: 'Sesi unggahan terputus, silakan ulangi.' });
          return;
        }
        fs.appendFileSync(tmpPath, req.body);
      }

      if (chunkIndex < totalChunks - 1) {
        res.json({ ok: true, completed: false, chunkIndex });
        return;
      }

      const finalName = `bg-video-${crypto.randomUUID()}${safeExt}`;
      const finalPath = path.resolve(UPLOADS_DIR, finalName);
      if (!finalPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      fs.renameSync(tmpPath, finalPath);

      const url = `/uploads/${finalName}`;
      const store = loadStore();
      const prevVideo = store.background.videoUrl;
      if (prevVideo && prevVideo.startsWith('/uploads/') && prevVideo !== url) {
        const oldPath = path.resolve(UPLOADS_DIR, path.basename(prevVideo));
        if (oldPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(oldPath)) {
          fs.unlink(oldPath, () => {});
        }
      }
      store.background.videoUrl = url;
      store.background.mode = 'video';
      saveStore(store, { syncSnapshot: true });

      res.json({ ok: true, completed: true, url, background: store.background });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memproses video.';
      res.status(500).json({ error: msg });
    }
  }
);

app.post(
  '/api/admin/upload/image',
  requireAdmin,
  (req, res) => {
    imageUpload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Gagal mengunggah gambar.' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'Tidak ada file gambar yang dipilih.' });
        return;
      }
      const url = `/uploads/${req.file.filename}`;
      res.json({ url });
    });
  }
);

// Always return JSON for /api errors
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server.';
  res.status(500).json({ error: message });
});

// Mount Vite dev middleware in development or serve dist/ in production
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
