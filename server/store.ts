import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface HotelProfile {
  headerMode: 'text' | 'image';
  brandLogoUrl: string;
  brandPrimary: string;
  brandSecondary: string;
  subtitle: string;
  tagline: string;
  publicDomain: string;
  avatarUrl: string;
  hotelAddress: string;
  hotelPhone: string;
  hotelEmail: string;
}

export interface BackgroundSettings {
  mode: 'image' | 'video';
  imageUrl: string;
  videoUrl: string;
  blurAmount: number;
  overlayOpacity: number;
}

export interface LinkSection {
  id: string;
  title: string;
  order: number;
}

export interface LinkSubItem {
  id: string;
  title: string;
  url: string;
}

export interface HotelLinkItem {
  id: string;
  sectionId: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  description: string;
  active: boolean;
  clicks: number;
  lastClickedAt: string | null;
  order: number;
  subLinks?: LinkSubItem[];
}

export type SocialPresetIcon =
  | 'whatsapp'
  | 'tiktok'
  | 'instagram'
  | 'facebook'
  | 'email'
  | 'website'
  | 'phone'
  | 'custom';

export interface SocialLogoItem {
  id: string;
  label: string;
  url: string;
  iconUrl: string;
  presetIcon: SocialPresetIcon;
  active: boolean;
  clicks: number;
  order: number;
}

export interface SubscriberItem {
  id: string;
  email: string;
  createdAt: string;
}

export interface RoomVideoItem {
  id: string;
  title: string;
  youtubeUrl: string;
  duration: string;
  description: string;
  active: boolean;
  order: number;
}

export interface RoomViewConfig {
  pageTitle: string;
  playlistTitle: string;
  subtitle: string;
  bookingUrl: string;
  whatsappUrl: string;
  videos: RoomVideoItem[];
}

export interface StoreData {
  profile: HotelProfile;
  background: BackgroundSettings;
  sections: LinkSection[];
  links: HotelLinkItem[];
  socialLinks: SocialLogoItem[];
  roomView: RoomViewConfig;
  pageViews: number;
  subscribers: SubscriberItem[];
  adminPasscodeHash: string;
  passcodeCustomized?: boolean;
}

export const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORE_PATH = path.resolve(DATA_DIR, 'store.json');

export const SNAPSHOT_DIR = path.resolve(process.cwd(), 'template-data');
export const SNAPSHOT_UPLOADS_DIR = path.resolve(SNAPSHOT_DIR, 'uploads');
const SNAPSHOT_STORE_PATH = path.resolve(SNAPSHOT_DIR, 'store.json');

// Salted scrypt hash for initial passcode configured on setup
const INITIAL_PASSCODE_HASH =
  '10164760f27a879b96d45abddd888b34:47d9fbcb750c3052726bed311a7559599ac3130481352c019f8b36cc467576bbd7d3a9e1f16e28ed9ab128a3e387bddb12962937493bc31347cac0b56773d1bf';

function createDefaultStore(): StoreData {
  return {
    profile: {
      headerMode: 'image',
      brandLogoUrl: '/api/drive/media/1IAwEEtazR8yapduW_h0_NUQtWnvDKlUo',
      brandPrimary: 'Grand Qin Hotel',
      brandSecondary: 'Banjarbaru',
      subtitle: '',
      tagline: 'The Best Muslim Friendly and Luxury Hotel',
      publicDomain: 'https://grandqinhotelbanjarbaru.lovable.app',
      avatarUrl: '/api/drive/media/1E9iVM51l8D72b04hdKgkwPb6bWrVelkz',
      hotelAddress: '',
      hotelPhone: '',
      hotelEmail: '',
    },
    background: {
      mode: 'video',
      imageUrl: '/api/drive/media/1T8ttz1kJgnnwuQa5HMJfBGfZK85AHXXi',
      videoUrl: '/api/drive/media/1FGt5MOmkhlxjthiAIo08yUEFS9DBSkx2',
      blurAmount: 6,
      overlayOpacity: 38,
    },
    sections: [
      { id: 'sec-main', title: '', order: 0 },
      { id: 'sec-about', title: 'About Us', order: 1 },
      { id: 'sec-promo', title: 'Hotel Promo', order: 2 },
      { id: 'sec-gallery', title: 'Galeri', order: 3 },
      { id: 'sec-keep-in-touch', title: 'Keep in touch', order: 4 },
    ],
    links: [
      {
        id: 'link-book-now',
        sectionId: 'sec-main',
        title: 'Book Now',
        url: 'https://grandqin.pesan.io/id/hotels/grand-qin-hotel-banjarbaru-syariah/select-date',
        thumbnailUrl: '/api/drive/media/1EkTp3pZs7ZBk72HretSJ96NSCs7GOnsD',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 0,
        subLinks: [],
      },
      {
        id: 'link-company-profile',
        sectionId: 'sec-about',
        title: 'Company Profile',
        url: 'https://qininfo.com/flipbook/hotel-profile-grand-qin-hotel-syariah-banjarbaru/',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 0,
        subLinks: [],
      },
      {
        id: 'link-tour-360',
        sectionId: 'sec-about',
        title: 'Hotel Tour 360',
        url: 'https://storage.wefinite.com/GrandQinBanjarbaru/',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 1,
        subLinks: [],
      },
      {
        id: 'link-wedding-package',
        sectionId: 'sec-promo',
        title: 'Wedding Package',
        url: '#wedding-package',
        thumbnailUrl: '',
        description: 'Pilih paket pernikahan resmi Grand Qin Hotel Banjarbaru.',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 0,
        subLinks: [
          {
            id: 'sub-wedding-allin',
            title: 'Wedding Package "ALL IN"',
            url: 'https://qininfo.com/8845-2/',
          },
          {
            id: 'sub-wedding-standard',
            title: 'Wedding Package "Standard"',
            url: 'https://qininfo.com/wedding-package/',
          },
        ],
      },
      {
        id: 'link-birthday-package',
        sectionId: 'sec-promo',
        title: 'Birthday Package',
        url: 'https://qininfo.com/10093-2/',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 1,
        subLinks: [],
      },
      {
        id: 'link-make-your-moment',
        sectionId: 'sec-promo',
        title: 'Make Your Moment',
        url: 'https://qininfo.com/make-your-moment/',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 2,
        subLinks: [],
      },
      {
        id: 'link-room',
        sectionId: 'sec-gallery',
        title: 'Room',
        url: '/room-view',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 0,
        subLinks: [],
      },
      {
        id: 'link-contact-whatsapp',
        sectionId: 'sec-keep-in-touch',
        title: 'Contact Us Via WhatsApp',
        url: 'https://wa.me/628115120099',
        thumbnailUrl: '',
        description: '',
        active: true,
        clicks: 0,
        lastClickedAt: null,
        order: 0,
        subLinks: [],
      },
    ],
    socialLinks: [
      {
        id: 'soc-whatsapp',
        label: 'WhatsApp',
        url: 'https://wa.me/628115120099',
        iconUrl: '',
        presetIcon: 'whatsapp',
        active: true,
        clicks: 0,
        order: 0,
      },
      {
        id: 'soc-website',
        label: 'Website',
        url: 'https://grandqinhotels.com',
        iconUrl: '',
        presetIcon: 'website',
        active: true,
        clicks: 0,
        order: 1,
      },
      {
        id: 'soc-tiktok',
        label: 'TikTok',
        url: 'https://www.tiktok.com/@grandqinhotelbanjarbaru',
        iconUrl: '',
        presetIcon: 'tiktok',
        active: true,
        clicks: 0,
        order: 2,
      },
      {
        id: 'soc-facebook',
        label: 'Facebook',
        url: 'https://www.facebook.com/GrandQinHotelBjb',
        iconUrl: '',
        presetIcon: 'facebook',
        active: true,
        clicks: 0,
        order: 3,
      },
      {
        id: 'soc-instagram',
        label: 'Instagram',
        url: 'https://www.instagram.com/grandqinhotelbanjarbaru/',
        iconUrl: '',
        presetIcon: 'instagram',
        active: true,
        clicks: 0,
        order: 4,
      },
    ],
    roomView: {
      pageTitle: 'Qin Room View',
      playlistTitle: 'Playlist Kamar',
      subtitle: 'Jelajahi tur video singkat setiap tipe kamar Grand Qin Hotel Syariah Banjarbaru.',
      bookingUrl: 'https://grandqin.pesan.io/id/hotels/grand-qin-hotel-banjarbaru-syariah/select-date',
      whatsappUrl: 'https://wa.me/628115120099',
      videos: [
        {
          id: 'room-comfort',
          title: 'Comfort',
          youtubeUrl: 'https://youtube.com/shorts/h6XhMhqLA6g',
          duration: '0:16',
          description: 'Kamar nyaman bernuansa hangat dan syariah untuk istirahat bisnis maupun keluarga.',
          active: true,
          order: 0,
        },
        {
          id: 'room-superior',
          title: 'Superior',
          youtubeUrl: 'https://youtube.com/shorts/VaZNrBxOggE',
          duration: '0:16',
          description: 'Ruang modern dengan tata letak lega dan fasilitas lengkap berstandar hotel bintang.',
          active: true,
          order: 1,
        },
        {
          id: 'room-superior-family',
          title: 'Superior Family',
          youtubeUrl: 'https://youtube.com/shorts/2gZnvaqsmlo',
          duration: '0:16',
          description: 'Pilihan ideal untuk kebersamaan keluarga dengan kapasitas tidur lebih lapang.',
          active: true,
          order: 2,
        },
        {
          id: 'room-superior-balcony',
          title: 'Superior Balcony',
          youtubeUrl: 'https://youtube.com/shorts/2Ri_Or62BDk',
          duration: '',
          description: 'Dilengkapi balkon pribadi untuk menikmati udara segar dan pemandangan kota Banjarbaru.',
          active: true,
          order: 3,
        },
        {
          id: 'room-business-suite',
          title: 'Business Suite',
          youtubeUrl: 'https://www.youtube.com/shorts/5BW4Ucsm5YU',
          duration: '',
          description: 'Suite eksklusif dengan area duduk terpisah untuk kenyamanan maksimal tamu VIP.',
          active: true,
          order: 4,
        },
      ],
    },
    pageViews: 0,
    subscribers: [],
    adminPasscodeHash: INITIAL_PASSCODE_HASH,
    passcodeCustomized: false,
  };
}

export function ensureDataDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function normalizeLoadedStore(parsed: Partial<StoreData>): StoreData {
  const defaults = createDefaultStore();
  const parsedRoomView = parsed.roomView;
  const roomView: RoomViewConfig = {
    pageTitle:
      typeof parsedRoomView?.pageTitle === 'string' && parsedRoomView.pageTitle.trim()
        ? parsedRoomView.pageTitle
        : defaults.roomView.pageTitle,
    playlistTitle:
      typeof parsedRoomView?.playlistTitle === 'string' && parsedRoomView.playlistTitle.trim()
        ? parsedRoomView.playlistTitle
        : defaults.roomView.playlistTitle,
    subtitle:
      typeof parsedRoomView?.subtitle === 'string'
        ? parsedRoomView.subtitle
        : defaults.roomView.subtitle,
    bookingUrl:
      typeof parsedRoomView?.bookingUrl === 'string' && parsedRoomView.bookingUrl.trim()
        ? parsedRoomView.bookingUrl
        : defaults.roomView.bookingUrl,
    whatsappUrl:
      typeof parsedRoomView?.whatsappUrl === 'string' && parsedRoomView.whatsappUrl.trim()
        ? parsedRoomView.whatsappUrl
        : defaults.roomView.whatsappUrl,
    videos: Array.isArray(parsedRoomView?.videos)
      ? parsedRoomView.videos.map((v, idx) => ({
          id: String(v.id || `room-${idx + 1}`),
          title: String(v.title || `Room ${idx + 1}`),
          youtubeUrl: String(v.youtubeUrl || ''),
          duration: String(v.duration || ''),
          description: String(v.description || ''),
          active: typeof v.active === 'boolean' ? v.active : true,
          order: typeof v.order === 'number' ? v.order : idx,
        }))
      : defaults.roomView.videos,
  };
  return {
    profile: { ...defaults.profile, ...(parsed.profile ?? {}) },
    background: { ...defaults.background, ...(parsed.background ?? {}) },
    sections: Array.isArray(parsed.sections) ? parsed.sections : defaults.sections,
    links: Array.isArray(parsed.links)
      ? parsed.links.map((l) => ({
          ...l,
          subLinks: Array.isArray(l.subLinks) ? l.subLinks : [],
        }))
      : defaults.links,
    socialLinks: Array.isArray(parsed.socialLinks)
      ? parsed.socialLinks
      : defaults.socialLinks,
    roomView,
    pageViews: typeof parsed.pageViews === 'number' ? parsed.pageViews : 0,
    subscribers: Array.isArray(parsed.subscribers) ? parsed.subscribers : [],
    adminPasscodeHash:
      typeof parsed.adminPasscodeHash === 'string' && parsed.adminPasscodeHash.includes(':')
        ? parsed.adminPasscodeHash
        : defaults.adminPasscodeHash,
    passcodeCustomized: Boolean(parsed.passcodeCustomized),
  };
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function extractUploadFilename(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const cleanUrl = url.trim().split('?')[0];
  if (!cleanUrl.startsWith('/uploads/')) return null;
  const filename = path.basename(cleanUrl);
  if (
    !filename ||
    `/uploads/${filename}` !== cleanUrl ||
    filename.startsWith('chunk-') ||
    filename.endsWith('.tmp')
  ) {
    return null;
  }
  return filename;
}

function collectActiveUploadFilenames(data: StoreData): Set<string> {
  const candidates: unknown[] = [
    data.profile.avatarUrl,
    data.profile.brandLogoUrl,
    data.background.imageUrl,
    data.background.videoUrl,
    ...data.links.map((item) => item.thumbnailUrl),
    ...data.socialLinks.map((item) => item.iconUrl),
  ];

  const active = new Set<string>();
  for (const candidate of candidates) {
    const filename = extractUploadFilename(candidate);
    if (filename) {
      active.add(filename);
    }
  }
  return active;
}

function safeCopyFileIncremental(srcDir: string, destDir: string, filename: string): void {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename || safeName.startsWith('chunk-') || safeName.endsWith('.tmp')) {
    return;
  }

  const srcPath = path.resolve(srcDir, safeName);
  const destPath = path.resolve(destDir, safeName);
  if (
    !srcPath.startsWith(srcDir + path.sep) ||
    !destPath.startsWith(destDir + path.sep)
  ) {
    return;
  }

  if (!fs.existsSync(srcPath)) return;
  const srcStat = fs.statSync(srcPath);
  if (!srcStat.isFile()) return;

  if (fs.existsSync(destPath)) {
    const destStat = fs.statSync(destPath);
    if (destStat.isFile() && destStat.size === srcStat.size) {
      return;
    }
  }

  const tmpDest = `${destPath}.${process.pid}.tmp`;
  fs.copyFileSync(srcPath, tmpDest);
  fs.renameSync(tmpDest, destPath);
}

export function syncRemixSnapshot(data: StoreData): void {
  fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  fs.mkdirSync(SNAPSHOT_UPLOADS_DIR, { recursive: true });

  // Strip visitor subscriber emails for privacy while preserving active passcode hash and appearance
  const sanitizedSnapshot: StoreData = {
    profile: data.profile,
    background: data.background,
    sections: data.sections,
    links: data.links,
    socialLinks: data.socialLinks,
    roomView: data.roomView,
    pageViews: data.pageViews,
    subscribers: [],
    adminPasscodeHash: data.adminPasscodeHash,
    passcodeCustomized: Boolean(data.passcodeCustomized),
  };

  const activeFiles = collectActiveUploadFilenames(sanitizedSnapshot);

  for (const filename of activeFiles) {
    safeCopyFileIncremental(UPLOADS_DIR, SNAPSHOT_UPLOADS_DIR, filename);
  }

  // Prune obsolete or replaced media files from the remix snapshot
  for (const entry of fs.readdirSync(SNAPSHOT_UPLOADS_DIR)) {
    if (entry.endsWith('.tmp') || !activeFiles.has(entry)) {
      const stalePath = path.resolve(SNAPSHOT_UPLOADS_DIR, entry);
      if (stalePath.startsWith(SNAPSHOT_UPLOADS_DIR + path.sep)) {
        try {
          fs.unlinkSync(stalePath);
        } catch {
          // ignore cleanup failures
        }
      }
    }
  }

  writeJsonAtomic(SNAPSHOT_STORE_PATH, sanitizedSnapshot);
}

function hydrateFromRemixSnapshot(): StoreData | null {
  if (!fs.existsSync(SNAPSHOT_STORE_PATH)) {
    return null;
  }
  try {
    const raw = fs.readFileSync(SNAPSHOT_STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const hydrated = normalizeLoadedStore(parsed);
    ensureDataDirs();

    if (fs.existsSync(SNAPSHOT_UPLOADS_DIR)) {
      for (const entry of fs.readdirSync(SNAPSHOT_UPLOADS_DIR)) {
        safeCopyFileIncremental(SNAPSHOT_UPLOADS_DIR, UPLOADS_DIR, entry);
      }
    }

    writeJsonAtomic(STORE_PATH, hydrated);
    return hydrated;
  } catch {
    return null;
  }
}

export function resolveUploadFilePath(rawFilename: string): string | null {
  const filename = path.basename(rawFilename || '');
  if (
    !filename ||
    filename !== rawFilename ||
    filename.startsWith('chunk-') ||
    filename.endsWith('.tmp')
  ) {
    return null;
  }

  const livePath = path.resolve(UPLOADS_DIR, filename);
  if (livePath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(livePath)) {
    return livePath;
  }

  const snapshotPath = path.resolve(SNAPSHOT_UPLOADS_DIR, filename);
  if (
    snapshotPath.startsWith(SNAPSHOT_UPLOADS_DIR + path.sep) &&
    fs.existsSync(snapshotPath)
  ) {
    return snapshotPath;
  }

  return null;
}

export function loadStore(): StoreData {
  ensureDataDirs();
  if (!fs.existsSync(STORE_PATH)) {
    const hydrated = hydrateFromRemixSnapshot();
    if (hydrated) {
      return hydrated;
    }
    const initial = createDefaultStore();
    saveStore(initial, { syncSnapshot: true });
    return initial;
  }
  try {
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const normalized = normalizeLoadedStore(parsed);

    // Ensure pre-existing saved data is immediately captured into the remix snapshot
    if (!fs.existsSync(SNAPSHOT_STORE_PATH)) {
      syncRemixSnapshot(normalized);
    }

    return normalized;
  } catch {
    const hydrated = hydrateFromRemixSnapshot();
    if (hydrated) {
      return hydrated;
    }
    const fallback = createDefaultStore();
    saveStore(fallback, { syncSnapshot: true });
    return fallback;
  }
}

export function saveStore(data: StoreData, options?: { syncSnapshot?: boolean }): void {
  ensureDataDirs();
  writeJsonAtomic(STORE_PATH, data);
  if (options?.syncSnapshot) {
    syncRemixSnapshot(data);
  }
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPasscode(
  candidate: string,
  storedHash: string,
  passcodeCustomized = false
): boolean {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (!passcodeCustomized && envPass) {
    const candidateBuf = Buffer.from(candidate, 'utf8');
    const envBuf = Buffer.from(envPass, 'utf8');
    if (candidateBuf.length !== envBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(candidateBuf, envBuf);
  }

  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  const derived = crypto.scryptSync(candidate, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sanitizeUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '#';
  if (trimmed.startsWith('#')) return trimmed;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      return trimmed;
    }
  } catch {
    // Allow bare domain strings by prepending https://
    if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(trimmed)) {
      return `https://${trimmed}`;
    }
  }
  return '#';
}
