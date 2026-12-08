import type {
  BackgroundSettings,
  HotelLinkItem,
  HotelProfile,
  LinkSection,
  MediaCategory,
  PublicHubData,
  RoomVideoItem,
  RoomViewConfig,
  SocialLogoItem,
  SocialPresetIcon,
} from '../types';

// Constants synchronized verbatim with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const BLUEPRINT_MEDIA_URL_PATTERN =
  /^(https:\/\/.+|\/media-db\/[a-zA-Z0-9_-]+|\/api\/drive\/media\/[a-zA-Z0-9_-]+)$/;

export const BLUEPRINT_LIMITS = {
  idMaxLength: 128,
  brandLogoUrlMaxLength: 1500,
  brandPrimaryMaxLength: 60,
  brandSecondaryMaxLength: 60,
  subtitleMaxLength: 120,
  taglineMaxLength: 280,
  publicDomainMaxLength: 300,
  avatarUrlMaxLength: 1500,
  hotelAddressMaxLength: 240,
  hotelPhoneMaxLength: 60,
  hotelEmailMaxLength: 120,
  bgImageUrlMaxLength: 1500,
  bgVideoUrlMaxLength: 1500,
  blurMin: 0,
  blurMax: 24,
  overlayMin: 10,
  overlayMax: 85,
  sectionsMaxItems: 30,
  sectionTitleMaxLength: 80,
  linksMaxItems: 100,
  linkTitleMaxLength: 120,
  linkDescriptionMaxLength: 400,
  socialMaxItems: 30,
  socialLabelMaxLength: 60,
  mediaNameMaxLength: 180,
  mediaContentTypeMaxLength: 100,
  mediaSizeMaxBytes: 104857600,
  mediaStoragePathMaxLength: 300,
  mediaDownloadUrlMaxLength: 1500,
  roomViewTitleMaxLength: 120,
  roomViewSubtitleMaxLength: 300,
  roomViewUrlMaxLength: 1500,
  roomViewVideosMaxItems: 50,
  roomVideoDurationMaxLength: 20,
  roomVideoDescriptionMaxLength: 400,
} as const;

const ALLOWED_PRESETS = new Set<SocialPresetIcon>([
  'whatsapp',
  'tiktok',
  'instagram',
  'facebook',
  'email',
  'website',
  'phone',
  'custom',
]);

const ALLOWED_CATEGORIES = new Set<MediaCategory>([
  'avatar',
  'brandLogo',
  'bgImage',
  'bgVideo',
  'linkThumb',
  'socialIcon',
  'other',
]);

export function sanitizeBlueprintId(rawId: string, prefix = 'item'): string {
  const cleaned = String(rawId || '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .slice(0, BLUEPRINT_LIMITS.idMaxLength);
  if (cleaned && BLUEPRINT_ID_PATTERN.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

export function clampString(value: unknown, maxLength: number): string {
  return String(value ?? '').slice(0, maxLength);
}

export function sanitizeHubProfileForFirestore(
  profile: HotelProfile
): HotelProfile {
  const cleanLogo = clampString(
    profile.brandLogoUrl,
    BLUEPRINT_LIMITS.brandLogoUrlMaxLength
  );
  const headerMode =
    profile.headerMode === 'image' && cleanLogo ? 'image' : 'text';
  return {
    headerMode,
    brandLogoUrl: cleanLogo,
    brandPrimary: clampString(
      profile.brandPrimary,
      BLUEPRINT_LIMITS.brandPrimaryMaxLength
    ),
    brandSecondary: clampString(
      profile.brandSecondary,
      BLUEPRINT_LIMITS.brandSecondaryMaxLength
    ),
    subtitle: clampString(profile.subtitle, BLUEPRINT_LIMITS.subtitleMaxLength),
    tagline: clampString(profile.tagline, BLUEPRINT_LIMITS.taglineMaxLength),
    publicDomain: clampString(
      profile.publicDomain,
      BLUEPRINT_LIMITS.publicDomainMaxLength
    ),
    avatarUrl: clampString(
      profile.avatarUrl,
      BLUEPRINT_LIMITS.avatarUrlMaxLength
    ),
    hotelAddress: clampString(
      profile.hotelAddress,
      BLUEPRINT_LIMITS.hotelAddressMaxLength
    ),
    hotelPhone: clampString(
      profile.hotelPhone,
      BLUEPRINT_LIMITS.hotelPhoneMaxLength
    ),
    hotelEmail: clampString(
      profile.hotelEmail,
      BLUEPRINT_LIMITS.hotelEmailMaxLength
    ),
  };
}

export function sanitizeHubBackgroundForFirestore(
  background: BackgroundSettings
): BackgroundSettings {
  const videoUrl = clampString(
    background.videoUrl,
    BLUEPRINT_LIMITS.bgVideoUrlMaxLength
  );
  const mode = background.mode === 'video' && videoUrl ? 'video' : 'image';
  const blurRaw = Number(background.blurAmount);
  const overlayRaw = Number(background.overlayOpacity);
  return {
    mode,
    imageUrl: clampString(
      background.imageUrl,
      BLUEPRINT_LIMITS.bgImageUrlMaxLength
    ),
    videoUrl,
    blurAmount: Math.min(
      BLUEPRINT_LIMITS.blurMax,
      Math.max(BLUEPRINT_LIMITS.blurMin, Number.isFinite(blurRaw) ? blurRaw : 6)
    ),
    overlayOpacity: Math.min(
      BLUEPRINT_LIMITS.overlayMax,
      Math.max(
        BLUEPRINT_LIMITS.overlayMin,
        Number.isFinite(overlayRaw) ? overlayRaw : 38
      )
    ),
  };
}

export function sanitizeHubConfigForFirestore(
  hub: PublicHubData,
  uid: string
): PublicHubData & { updatedBy: string } {
  const safeUid = sanitizeBlueprintId(uid, 'admin');
  const sections: LinkSection[] = (hub.sections || [])
    .slice(0, BLUEPRINT_LIMITS.sectionsMaxItems)
    .map((sec, idx) => ({
      id: sanitizeBlueprintId(sec.id, `sec-${idx}`),
      title: clampString(sec.title, BLUEPRINT_LIMITS.sectionTitleMaxLength),
      order: typeof sec.order === 'number' ? sec.order : idx,
    }));

  const links: HotelLinkItem[] = (hub.links || [])
    .slice(0, BLUEPRINT_LIMITS.linksMaxItems)
    .map((link, idx) => ({
      id: sanitizeBlueprintId(link.id, `link-${idx}`),
      sectionId: sanitizeBlueprintId(
        link.sectionId,
        sections[0]?.id || 'sec-main'
      ),
      title: clampString(
        link.title || 'Untitled Link',
        BLUEPRINT_LIMITS.linkTitleMaxLength
      ),
      url: clampString(link.url || '#', 1500),
      thumbnailUrl: clampString(link.thumbnailUrl, 1500),
      description: clampString(
        link.description,
        BLUEPRINT_LIMITS.linkDescriptionMaxLength
      ),
      active: Boolean(link.active),
      clicks: typeof link.clicks === 'number' ? link.clicks : 0,
      lastClickedAt: link.lastClickedAt || null,
      order: typeof link.order === 'number' ? link.order : idx,
      subLinks: Array.isArray(link.subLinks)
        ? link.subLinks.slice(0, 20).map((sub, subIdx) => ({
            id: sanitizeBlueprintId(sub.id, `sub-${subIdx}`),
            title: clampString(sub.title, BLUEPRINT_LIMITS.linkTitleMaxLength),
            url: clampString(sub.url || '#', 1500),
          }))
        : [],
    }));

  const socialLinks: SocialLogoItem[] = (hub.socialLinks || [])
    .slice(0, BLUEPRINT_LIMITS.socialMaxItems)
    .map((item, idx) => {
      const iconUrl = clampString(item.iconUrl, 1500);
      const preset = ALLOWED_PRESETS.has(item.presetIcon)
        ? item.presetIcon
        : 'custom';
      return {
        id: sanitizeBlueprintId(item.id, `soc-${idx}`),
        label: clampString(
          item.label || 'Logo',
          BLUEPRINT_LIMITS.socialLabelMaxLength
        ),
        url: clampString(item.url || '#', 1500),
        iconUrl,
        presetIcon: iconUrl ? 'custom' : preset,
        active: Boolean(item.active),
        clicks: typeof item.clicks === 'number' ? item.clicks : 0,
        order: typeof item.order === 'number' ? item.order : idx,
      };
    });

  const result: PublicHubData & { updatedBy: string } = {
    profile: sanitizeHubProfileForFirestore(hub.profile),
    background: sanitizeHubBackgroundForFirestore(hub.background),
    sections,
    links,
    socialLinks,
    updatedBy: safeUid,
  };

  if (hub.roomView) {
    result.roomView = sanitizeRoomViewForFirestore(hub.roomView);
  }

  return result;
}

export function sanitizeRoomViewForFirestore(
  roomView: RoomViewConfig
): RoomViewConfig {
  const videos: RoomVideoItem[] = (roomView.videos || [])
    .slice(0, BLUEPRINT_LIMITS.roomViewVideosMaxItems)
    .map((v, idx) => ({
      id: sanitizeBlueprintId(v.id, `room-${idx + 1}`),
      title: clampString(
        v.title || `Room ${idx + 1}`,
        BLUEPRINT_LIMITS.roomViewTitleMaxLength
      ),
      youtubeUrl: clampString(v.youtubeUrl, BLUEPRINT_LIMITS.roomViewUrlMaxLength),
      duration: clampString(v.duration, BLUEPRINT_LIMITS.roomVideoDurationMaxLength),
      description: clampString(
        v.description,
        BLUEPRINT_LIMITS.roomVideoDescriptionMaxLength
      ),
      active: typeof v.active === 'boolean' ? v.active : true,
      order: typeof v.order === 'number' ? v.order : idx,
    }));

  return {
    pageTitle:
      clampString(
        (roomView.pageTitle || '').trim(),
        BLUEPRINT_LIMITS.roomViewTitleMaxLength
      ) || 'Qin Room View',
    playlistTitle:
      clampString(
        (roomView.playlistTitle || '').trim(),
        BLUEPRINT_LIMITS.roomViewTitleMaxLength
      ) || 'Playlist Kamar',
    subtitle: clampString(
      roomView.subtitle,
      BLUEPRINT_LIMITS.roomViewSubtitleMaxLength
    ),
    bookingUrl: clampString(
      roomView.bookingUrl,
      BLUEPRINT_LIMITS.roomViewUrlMaxLength
    ),
    whatsappUrl: clampString(
      roomView.whatsappUrl,
      BLUEPRINT_LIMITS.roomViewUrlMaxLength
    ),
    videos,
  };
}

export function sanitizeMediaCategory(category: MediaCategory): MediaCategory {
  return ALLOWED_CATEGORIES.has(category) ? category : 'other';
}

export function validateMediaAssetPayload(input: {
  id: string;
  kind: 'image' | 'video';
  category: MediaCategory;
  name: string;
  contentType: string;
  sizeBytes: number;
  storagePath: string;
  downloadUrl: string;
  uploadedBy: string;
}) {
  const id = sanitizeBlueprintId(input.id, 'media');
  const uploadedBy = sanitizeBlueprintId(input.uploadedBy, 'admin');
  const downloadUrl = clampString(
    input.downloadUrl,
    BLUEPRINT_LIMITS.mediaDownloadUrlMaxLength
  );
  if (!BLUEPRINT_MEDIA_URL_PATTERN.test(downloadUrl)) {
    throw new Error('URL media Firebase tidak valid.');
  }
  const sizeBytes = Math.min(
    BLUEPRINT_LIMITS.mediaSizeMaxBytes,
    Math.max(0, Math.round(Number(input.sizeBytes) || 0))
  );

  return {
    id,
    kind: input.kind === 'video' ? ('video' as const) : ('image' as const),
    category: sanitizeMediaCategory(input.category),
    name:
      clampString(input.name.trim(), BLUEPRINT_LIMITS.mediaNameMaxLength) ||
      'media-file',
    contentType:
      clampString(
        input.contentType.trim(),
        BLUEPRINT_LIMITS.mediaContentTypeMaxLength
      ) || 'application/octet-stream',
    sizeBytes,
    storagePath: clampString(
      input.storagePath.trim(),
      BLUEPRINT_LIMITS.mediaStoragePathMaxLength
    ),
    downloadUrl,
    uploadedBy,
  };
}
