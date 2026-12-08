import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  Eye,
  EyeOff,
  Film,
  Globe,
  HardDrive,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  FirebaseConnectionBanner,
  FirebaseMediaTab,
} from './FirebaseMediaTab';
import { useFirebase } from './FirebaseProvider';
import { SocialPresetSvg } from './SocialLogoBar';
import { ResolvedImg, ResolvedVideo } from './ResolvedMedia';
import {
  formatFirebaseMediaError,
  loadPublicHubFromFirestore,
  savePublicHubToFirestore,
} from '../lib/firebaseMedia';
import {
  deleteGoogleDriveMediaAsset,
  formatGoogleDriveError,
  isGoogleDriveMediaUrl,
  listGoogleDriveMediaAssets,
  migrateUrlToGoogleDrive,
  uploadMediaToGoogleDrive,
} from '../lib/googleDriveMedia';
import type {
  AdminHubState,
  BackgroundSettings,
  HotelLinkItem,
  HotelProfile,
  LinkSection,
  MediaAssetRecord,
  MediaCategory,
  PublicHubData,
  SocialLogoItem,
  SocialPresetIcon,
} from '../types';

interface AdminPanelProps {
  token: string;
  onClose: () => void;
  onLogout: () => void;
  onPublicDataUpdated: (updated?: PublicHubData) => void;
}

type AdminTab = 'home' | 'links' | 'social' | 'media' | 'analytics' | 'passcode';

const PRESET_IMAGES = [
  {
    label: 'Hotel Aerial',
    url: '/src/assets/images/hotel_aerial_bg_1795870209729.jpg',
  },
  {
    label: 'Hotel Entrance',
    url: '/src/assets/images/hotel_avatar_crest_1795870209625.jpg',
  },
  {
    label: 'Pool Promo',
    url: '/src/assets/images/hotel_promo_pool_1795870209754.jpg',
  },
  {
    label: 'Deluxe Room',
    url: '/src/assets/images/hotel_deluxe_room_1795870209321.jpg',
  },
  {
    label: 'Japanese Dining',
    url: '/src/assets/images/hotel_dining_tokyo_1795870210198.jpg',
  },
  {
    label: 'Cake Shop',
    url: '/src/assets/images/hotel_bakery_cake_1795870210532.jpg',
  },
];

export function AdminPanel({
  token,
  onClose,
  onLogout,
  onPublicDataUpdated,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('home');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [profile, setProfile] = useState<HotelProfile | null>(null);
  const [background, setBackground] = useState<BackgroundSettings | null>(null);
  const [sections, setSections] = useState<LinkSection[]>([]);
  const [links, setLinks] = useState<HotelLinkItem[]>([]);
  const [socialLinks, setSocialLinks] = useState<SocialLogoItem[]>([]);
  const [pageViews, setPageViews] = useState(0);
  const [subscribers, setSubscribers] = useState<AdminHubState['subscribers']>([]);

  const {
    user: firebaseUser,
    authReady,
    driveAccessToken,
    hasDriveAccess,
    clearDriveToken,
  } = useFirebase();

  // Video upload progress & Google Drive media state
  const [videoUploading, setVideoUploading] = useState(false);
  const [videoProgress, setVideoProgress] = useState(0);
  const [imageUploading, setImageUploading] = useState(false);
  const [mediaAssets, setMediaAssets] = useState<MediaAssetRecord[]>([]);
  const [loadingMediaAssets, setLoadingMediaAssets] = useState(false);
  const [migratingMedia, setMigratingMedia] = useState(false);

  // Add section / link states
  const [newSectionTitle, setNewSectionTitle] = useState('');
  const [newLinkSectionId, setNewLinkSectionId] = useState('');
  const [newLinkTitle, setNewLinkTitle] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [newLinkDesc, setNewLinkDesc] = useState('');
  const [newLinkThumb, setNewLinkThumb] = useState('');

  // Add bottom social/custom logo states
  const [newSocialLabel, setNewSocialLabel] = useState('');
  const [newSocialUrl, setNewSocialUrl] = useState('');
  const [newSocialIconUrl, setNewSocialIconUrl] = useState('');
  const [newSocialPreset, setNewSocialPreset] = useState<SocialPresetIcon>('whatsapp');

  // Passcode update states
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [showCurrentPass, setShowCurrentPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  }

  const refreshDriveAssets = useCallback(async () => {
    if (!driveAccessToken) {
      setMediaAssets([]);
      return;
    }
    setLoadingMediaAssets(true);
    try {
      const list = await listGoogleDriveMediaAssets(driveAccessToken);
      setMediaAssets(list);
    } catch (err) {
      const parsed = formatGoogleDriveError(err);
      if (parsed.isAuthExpired) {
        clearDriveToken();
      }
      setErrorMsg(parsed.message);
    } finally {
      setLoadingMediaAssets(false);
    }
  }, [driveAccessToken, clearDriveToken]);

  useEffect(() => {
    if (!authReady || !hasDriveAccess || !driveAccessToken) {
      setMediaAssets([]);
      return;
    }
    void refreshDriveAssets();
  }, [authReady, hasDriveAccess, driveAccessToken, refreshDriveAssets]);

  async function fetchAdminState() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [apiRes, firestoreHub] = await Promise.all([
        fetch('/api/admin/state', {
          headers: { Authorization: `Bearer ${token}` },
        }),
        loadPublicHubFromFirestore({ includeInactive: true }).catch(() => null),
      ]);
      if (apiRes.status === 401) {
        onLogout();
        return;
      }
      const data = (await apiRes.json()) as AdminHubState;
      const apiLinksById = new Map(data.links.map((l) => [l.id, l]));
      const apiSocialById = new Map(
        (data.socialLinks || []).map((s) => [s.id, s])
      );

      const nextProfile = firestoreHub?.profile ?? data.profile;
      const nextBackground = firestoreHub?.background ?? data.background;
      const nextSections =
        firestoreHub && firestoreHub.sections.length > 0
          ? firestoreHub.sections
          : data.sections;
      const nextLinks =
        firestoreHub && firestoreHub.links.length > 0
          ? firestoreHub.links.map((l) => {
              const apiMatch = apiLinksById.get(l.id);
              return apiMatch
                ? {
                    ...l,
                    clicks: apiMatch.clicks,
                    lastClickedAt: apiMatch.lastClickedAt,
                  }
                : l;
            })
          : data.links;
      const nextSocialLinks =
        firestoreHub && firestoreHub.socialLinks.length > 0
          ? firestoreHub.socialLinks.map((s) => {
              const apiMatch = apiSocialById.get(s.id);
              return apiMatch ? { ...s, clicks: apiMatch.clicks } : s;
            })
          : Array.isArray(data.socialLinks)
            ? data.socialLinks
            : [];

      setProfile(nextProfile);
      setBackground(nextBackground);
      setSections(nextSections);
      setLinks(nextLinks);
      setSocialLinks(nextSocialLinks);
      setPageViews(data.pageViews);
      setSubscribers(data.subscribers);
      if (nextSections.length > 0 && !newLinkSectionId) {
        setNewLinkSectionId(nextSections[0].id);
      }
    } catch {
      setErrorMsg('Gagal memuat data admin.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchAdminState();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function uploadImageToExpress(file: File): Promise<string> {
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch('/api/admin/upload/image', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData,
    });
    if (res.status === 401) {
      onLogout();
      throw new Error('Sesi admin berakhir, silakan masuk kembali.');
    }
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? ((await res.json()) as { url?: string; error?: string })
      : {};
    if (!res.ok || !data.url) {
      throw new Error(data.error || 'Gagal mengunggah gambar ke server.');
    }
    return data.url;
  }

  async function uploadVideoToExpress(
    file: File,
    fileExt: string
  ): Promise<string> {
    const chunkSize = 2 * 1024 * 1024;
    const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
    const uploadId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

    let uploadedUrl = '';
    for (let i = 0; i < totalChunks; i += 1) {
      const start = i * chunkSize;
      const end = Math.min(file.size, start + chunkSize);
      const chunk = file.slice(start, end);

      const res = await fetch('/api/admin/upload/video-chunk', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          Authorization: `Bearer ${token}`,
          'x-upload-id': uploadId,
          'x-chunk-index': String(i),
          'x-total-chunks': String(totalChunks),
          'x-file-ext': fileExt,
        },
        body: chunk,
      });
      if (res.status === 401) {
        onLogout();
        throw new Error('Sesi admin berakhir, silakan masuk kembali.');
      }
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json()) as { url?: string; error?: string })
        : {};
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengunggah potongan video.');
      }
      setVideoProgress(Math.round(((i + 1) / totalChunks) * 100));
      if (data.url) {
        uploadedUrl = data.url;
      }
    }

    if (!uploadedUrl) {
      throw new Error('Gagal memproses URL video dari server.');
    }
    return uploadedUrl;
  }

  async function persistConfig(
    nextProfile: HotelProfile,
    nextBg: BackgroundSettings,
    nextSections: LinkSection[],
    nextLinks: HotelLinkItem[],
    successText = 'Perubahan berhasil disimpan.',
    nextSocialLinks: SocialLogoItem[] = socialLinks
  ) {
    setSaving(true);
    setErrorMsg('');
    try {
      const publicPayload: PublicHubData = {
        profile: nextProfile,
        background: nextBg,
        sections: [...nextSections].sort((a, b) => a.order - b.order),
        links: [...nextLinks].sort((a, b) => a.order - b.order),
        socialLinks: [...nextSocialLinks].sort((a, b) => a.order - b.order),
      };

      const idToken = firebaseUser
        ? await firebaseUser.getIdToken().catch(() => null)
        : null;
      const res = await fetch('/api/admin/config', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(idToken ? { 'X-Firebase-Id-Token': idToken } : {}),
        },
        body: JSON.stringify(publicPayload),
      });
      if (res.status === 401) {
        onLogout();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error || 'Gagal menyimpan perubahan.');
        return;
      }
      const updated = (await res.json()) as AdminHubState;

      try {
        await savePublicHubToFirestore({
          profile: updated.profile,
          background: updated.background,
          sections: [...updated.sections].sort((a, b) => a.order - b.order),
          links: [...updated.links].sort((a, b) => a.order - b.order),
          socialLinks: [...(updated.socialLinks || [])].sort(
            (a, b) => a.order - b.order
          ),
          ...(updated.roomView
            ? {
                roomView: {
                  ...updated.roomView,
                  videos: [...(updated.roomView.videos || [])].sort(
                    (a, b) => a.order - b.order
                  ),
                },
              }
            : {}),
        });
      } catch (fbErr) {
        const parsed = formatFirebaseMediaError(fbErr);
        setErrorMsg(parsed.message);
        return;
      }

      setProfile(updated.profile);
      setBackground(updated.background);
      setSections(updated.sections);
      setLinks(updated.links);
      setSocialLinks(Array.isArray(updated.socialLinks) ? updated.socialLinks : []);
      onPublicDataUpdated({
        profile: updated.profile,
        background: updated.background,
        sections: [...updated.sections].sort((a, b) => a.order - b.order),
        links: [...updated.links]
          .filter((l) => l.active)
          .sort((a, b) => a.order - b.order),
        socialLinks: [...(updated.socialLinks || [])]
          .filter((s) => s.active)
          .sort((a, b) => a.order - b.order),
        ...(updated.roomView
          ? {
              roomView: {
                ...updated.roomView,
                videos: [...(updated.roomView.videos || [])]
                  .filter((v) => v.active)
                  .sort((a, b) => a.order - b.order),
              },
            }
          : {}),
      });
      showToast(successText);
    } catch {
      setErrorMsg('Kesalahan koneksi saat menyimpan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleVideoUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: 'bgVideo' | 'library' = 'bgVideo'
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !background || !profile) return;

    const extMatch = file.name.toLowerCase().match(/\.(mp4|webm|mov|m4v)$/);
    const mimeMap: Record<string, string> = {
      'video/mp4': '.mp4',
      'video/x-m4v': '.mp4',
      'video/webm': '.webm',
      'video/quicktime': '.mov',
    };
    const fileExt = mimeMap[file.type] || (extMatch ? `.${extMatch[1]}` : '');

    if (!fileExt) {
      setErrorMsg('Format video harus MP4, WebM, atau MOV.');
      return;
    }

    const maxBytes = 80 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg('Ukuran video maksimal 80 MB.');
      return;
    }

    if (target === 'library' && (!hasDriveAccess || !driveAccessToken)) {
      setErrorMsg(
        'Klik "Sign in with Google" di banner atas untuk mengunggah video ke Google Drive.'
      );
      return;
    }

    setVideoUploading(true);
    setVideoProgress(0);
    setErrorMsg('');

    try {
      let uploadedUrl = '';
      let storedInDrive = false;

      if (hasDriveAccess && driveAccessToken) {
        const asset = await uploadMediaToGoogleDrive({
          accessToken: driveAccessToken,
          file,
          kind: 'video',
          category: target === 'library' ? 'other' : 'bgVideo',
          onProgress: setVideoProgress,
        });
        uploadedUrl = asset.downloadUrl;
        storedInDrive = true;
        setMediaAssets((prev) => [
          asset,
          ...prev.filter((a) => a.id !== asset.id),
        ]);
      } else {
        uploadedUrl = await uploadVideoToExpress(file, fileExt);
      }

      if (target === 'library') {
        showToast('Video berhasil disimpan permanen di Google Drive!');
        return;
      }

      const nextBg: BackgroundSettings = {
        ...background,
        videoUrl: uploadedUrl,
        mode: 'video',
      };
      setBackground(nextBg);
      await persistConfig(
        profile,
        nextBg,
        sections,
        links,
        storedInDrive
          ? 'Video background berhasil disimpan permanen di Google Drive!'
          : 'Video background berhasil diganti! (Hubungkan Google Drive untuk simpan permanen)'
      );
    } catch (err) {
      const parsed = formatGoogleDriveError(err);
      if (parsed.isAuthExpired) {
        clearDriveToken();
      }
      setErrorMsg(parsed.message);
    } finally {
      setVideoUploading(false);
    }
  }

  async function handleImageUpload(
    e: ChangeEvent<HTMLInputElement>,
    target: 'avatar' | 'brandLogo' | 'bgImage' | 'newLinkThumb' | 'newSocialIcon' | 'library' | string
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (target === 'library' && (!hasDriveAccess || !driveAccessToken)) {
      setErrorMsg(
        'Klik "Sign in with Google" di banner atas untuk mengunggah foto ke Google Drive.'
      );
      return;
    }

    setImageUploading(true);
    setErrorMsg('');

    const category: MediaCategory =
      target === 'avatar'
        ? 'avatar'
        : target === 'brandLogo'
          ? 'brandLogo'
          : target === 'bgImage'
            ? 'bgImage'
            : target === 'newSocialIcon' || target.startsWith('social:')
              ? 'socialIcon'
              : target === 'library'
                ? 'other'
                : 'linkThumb';

    try {
      let uploadedUrl = '';
      let storedInDrive = false;

      if (hasDriveAccess && driveAccessToken) {
        const asset = await uploadMediaToGoogleDrive({
          accessToken: driveAccessToken,
          file,
          kind: 'image',
          category,
        });
        uploadedUrl = asset.downloadUrl;
        storedInDrive = true;
        setMediaAssets((prev) => [
          asset,
          ...prev.filter((a) => a.id !== asset.id),
        ]);
      } else {
        uploadedUrl = await uploadImageToExpress(file);
      }

      if (target === 'library') {
        showToast('Foto berhasil disimpan permanen di Google Drive!');
        return;
      }

      const driveSuffix = storedInDrive
        ? 'disimpan permanen di Google Drive!'
        : 'diganti! (Hubungkan Google Drive untuk simpan permanen)';

      if (target === 'avatar' && profile && background) {
        const nextProfile = { ...profile, avatarUrl: uploadedUrl };
        setProfile(nextProfile);
        await persistConfig(
          nextProfile,
          background,
          sections,
          links,
          `Foto profil hotel berhasil ${driveSuffix}`
        );
      } else if (target === 'brandLogo' && profile && background) {
        const nextProfile: HotelProfile = {
          ...profile,
          brandLogoUrl: uploadedUrl,
          headerMode: 'image',
        };
        setProfile(nextProfile);
        await persistConfig(
          nextProfile,
          background,
          sections,
          links,
          `Gambar logo judul berhasil ${driveSuffix}`
        );
      } else if (target === 'bgImage' && profile && background) {
        const nextBg: BackgroundSettings = {
          ...background,
          imageUrl: uploadedUrl,
          mode: 'image',
        };
        setBackground(nextBg);
        await persistConfig(
          profile,
          nextBg,
          sections,
          links,
          `Foto background berhasil ${driveSuffix}`
        );
      } else if (target === 'newLinkThumb') {
        setNewLinkThumb(uploadedUrl);
        showToast(
          storedInDrive
            ? 'Ikon tersimpan permanen di Google Drive.'
            : 'Ikon siap digunakan untuk tombol baru.'
        );
      } else if (target === 'newSocialIcon') {
        setNewSocialIconUrl(uploadedUrl);
        setNewSocialPreset('custom');
        showToast(
          storedInDrive
            ? 'Logo baru tersimpan permanen di Google Drive dan siap ditambahkan.'
            : 'Logo baru siap ditambahkan.'
        );
      } else if (target.startsWith('social:') && profile && background) {
        const socialId = target.slice('social:'.length);
        const nextSocial = socialLinks.map((item) =>
          item.id === socialId
            ? { ...item, iconUrl: uploadedUrl, presetIcon: 'custom' as const }
            : item
        );
        setSocialLinks(nextSocial);
        await persistConfig(
          profile,
          background,
          sections,
          links,
          `Logo bawah berhasil ${driveSuffix}`,
          nextSocial
        );
      } else if (profile && background) {
        const nextLinks = links.map((l) =>
          l.id === target ? { ...l, thumbnailUrl: uploadedUrl } : l
        );
        setLinks(nextLinks);
        await persistConfig(
          profile,
          background,
          sections,
          nextLinks,
          `Ikon menu berhasil ${driveSuffix}`
        );
      }
    } catch (err) {
      const parsed = formatGoogleDriveError(err);
      if (parsed.isAuthExpired) {
        clearDriveToken();
      }
      setErrorMsg(parsed.message);
    } finally {
      setImageUploading(false);
    }
  }

  async function handleMigrateAllMedia(includePresets = false) {
    if (!profile || !background) return;
    if (!hasDriveAccess || !driveAccessToken) {
      setErrorMsg(
        'Klik "Sign in with Google" di banner atas terlebih dahulu untuk menyambungkan Google Drive.'
      );
      return;
    }

    setMigratingMedia(true);
    setErrorMsg('');

    try {
      const migratedCache = new Map<string, string>();
      const migrateIfNeeded = async (
        rawUrl: string,
        kind: 'image' | 'video',
        category: MediaCategory,
        name: string
      ): Promise<string> => {
        if (!rawUrl || isGoogleDriveMediaUrl(rawUrl)) return rawUrl;
        const cached = migratedCache.get(rawUrl);
        if (cached) return cached;
        const asset = await migrateUrlToGoogleDrive({
          accessToken: driveAccessToken,
          url: rawUrl,
          kind,
          category,
          name,
        });
        migratedCache.set(rawUrl, asset.downloadUrl);
        return asset.downloadUrl;
      };

      const nextProfile: HotelProfile = {
        ...profile,
        avatarUrl: await migrateIfNeeded(
          profile.avatarUrl,
          'image',
          'avatar',
          'hotel-avatar.jpg'
        ),
        brandLogoUrl: await migrateIfNeeded(
          profile.brandLogoUrl,
          'image',
          'brandLogo',
          'hotel-wordmark.png'
        ),
      };

      const nextBackground: BackgroundSettings = {
        ...background,
        imageUrl: await migrateIfNeeded(
          background.imageUrl,
          'image',
          'bgImage',
          'hotel-background.jpg'
        ),
        videoUrl: await migrateIfNeeded(
          background.videoUrl,
          'video',
          'bgVideo',
          'hotel-background.mp4'
        ),
      };

      const nextLinks: HotelLinkItem[] = [];
      for (const link of links) {
        const migratedThumb = await migrateIfNeeded(
          link.thumbnailUrl,
          'image',
          'linkThumb',
          `${link.id}.jpg`
        );
        nextLinks.push({ ...link, thumbnailUrl: migratedThumb });
      }

      const nextSocial: SocialLogoItem[] = [];
      for (const soc of socialLinks) {
        const migratedIcon = await migrateIfNeeded(
          soc.iconUrl,
          'image',
          'socialIcon',
          `${soc.id}.png`
        );
        nextSocial.push({ ...soc, iconUrl: migratedIcon });
      }

      if (includePresets) {
        for (const preset of PRESET_IMAGES) {
          const alreadySaved = mediaAssets.some(
            (a) => a.name === `${preset.label}.jpg`
          );
          if (!alreadySaved && !migratedCache.has(preset.url)) {
            await migrateIfNeeded(
              preset.url,
              'image',
              'other',
              `${preset.label}.jpg`
            );
          }
        }
      }

      setProfile(nextProfile);
      setBackground(nextBackground);
      setLinks(nextLinks);
      setSocialLinks(nextSocial);

      await persistConfig(
        nextProfile,
        nextBackground,
        sections,
        nextLinks,
        'Semua foto & video berhasil disimpan permanen di Google Drive!',
        nextSocial
      );
      await refreshDriveAssets();
    } catch (err) {
      const parsed = formatGoogleDriveError(err);
      if (parsed.isAuthExpired) {
        clearDriveToken();
      }
      setErrorMsg(parsed.message);
    } finally {
      setMigratingMedia(false);
    }
  }

  async function handleApplyMediaAsset(
    asset: MediaAssetRecord,
    slot: 'bgImage' | 'bgVideo' | 'avatar' | 'brandLogo'
  ) {
    if (!profile || !background) return;
    if (slot === 'bgImage') {
      const nextBg: BackgroundSettings = {
        ...background,
        imageUrl: asset.downloadUrl,
        mode: 'image',
      };
      setBackground(nextBg);
      await persistConfig(
        profile,
        nextBg,
        sections,
        links,
        'Foto latar berhasil diterapkan dari Google Drive!'
      );
    } else if (slot === 'bgVideo') {
      const nextBg: BackgroundSettings = {
        ...background,
        videoUrl: asset.downloadUrl,
        mode: 'video',
      };
      setBackground(nextBg);
      await persistConfig(
        profile,
        nextBg,
        sections,
        links,
        'Video latar berhasil diterapkan dari Google Drive!'
      );
    } else if (slot === 'avatar') {
      const nextProfile: HotelProfile = {
        ...profile,
        avatarUrl: asset.downloadUrl,
      };
      setProfile(nextProfile);
      await persistConfig(
        nextProfile,
        background,
        sections,
        links,
        'Foto profil berhasil diterapkan dari Google Drive!'
      );
    } else if (slot === 'brandLogo') {
      const nextProfile: HotelProfile = {
        ...profile,
        brandLogoUrl: asset.downloadUrl,
        headerMode: 'image',
      };
      setProfile(nextProfile);
      await persistConfig(
        nextProfile,
        background,
        sections,
        links,
        'Logo judul berhasil diterapkan dari Google Drive!'
      );
    }
  }

  async function handleDeleteMediaAsset(asset: MediaAssetRecord) {
    if (!driveAccessToken) {
      setErrorMsg(
        'Aktifkan sesi Google Drive di banner atas terlebih dahulu.'
      );
      return;
    }
    setErrorMsg('');
    try {
      await deleteGoogleDriveMediaAsset(driveAccessToken, asset.id);
      setMediaAssets((prev) => prev.filter((a) => a.id !== asset.id));
      showToast(`"${asset.name}" telah dihapus dari Google Drive.`);
    } catch (err) {
      const parsed = formatGoogleDriveError(err);
      if (parsed.isAuthExpired) {
        clearDriveToken();
      }
      setErrorMsg(parsed.message);
    }
  }

  function handleAddSection(e: FormEvent) {
    e.preventDefault();
    const title = newSectionTitle.trim();
    if (!title || !profile || !background) return;
    const newSec: LinkSection = {
      id: `sec-${Date.now().toString(36)}`,
      title,
      order: sections.length,
    };
    const nextSections = [...sections, newSec];
    setSections(nextSections);
    setNewSectionTitle('');
    setNewLinkSectionId(newSec.id);
    void persistConfig(profile, background, nextSections, links, 'Kategori baru ditambahkan.');
  }

  function handleDeleteSection(sectionId: string) {
    if (!profile || !background) return;
    const nextSections = sections.filter((s) => s.id !== sectionId);
    const nextLinks = links.filter((l) => l.sectionId !== sectionId);
    setSections(nextSections);
    setLinks(nextLinks);
    void persistConfig(profile, background, nextSections, nextLinks, 'Kategori dihapus.');
  }

  function handleAddLink(e: FormEvent) {
    e.preventDefault();
    const title = newLinkTitle.trim();
    if (!title || !profile || !background) return;
    const targetSec = newLinkSectionId || sections[0]?.id || 'sec-promo';
    const secLinksCount = links.filter((l) => l.sectionId === targetSec).length;
    const newItem: HotelLinkItem = {
      id: `link-${Date.now().toString(36)}`,
      sectionId: targetSec,
      title,
      url: newLinkUrl.trim() || '#',
      thumbnailUrl: newLinkThumb,
      description: newLinkDesc.trim(),
      active: true,
      clicks: 0,
      lastClickedAt: null,
      order: secLinksCount,
    };
    const nextLinks = [...links, newItem];
    setLinks(nextLinks);
    setNewLinkTitle('');
    setNewLinkUrl('');
    setNewLinkDesc('');
    void persistConfig(profile, background, sections, nextLinks, 'Tombol menu ditambahkan.');
  }

  function moveLink(linkId: string, direction: -1 | 1) {
    const target = links.find((l) => l.id === linkId);
    if (!target) return;
    const sameSection = links
      .filter((l) => l.sectionId === target.sectionId)
      .sort((a, b) => a.order - b.order);
    const idx = sameSection.findIndex((l) => l.id === linkId);
    const swapIdx = idx + direction;
    if (swapIdx < 0 || swapIdx >= sameSection.length) return;

    const reordered = [...sameSection];
    const [removed] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, removed);

    const updatedOrderMap = new Map(reordered.map((item, i) => [item.id, i]));
    setLinks((prev) =>
      prev.map((l) =>
        updatedOrderMap.has(l.id) ? { ...l, order: updatedOrderMap.get(l.id)! } : l
      )
    );
  }

  function moveSection(sectionId: string, direction: -1 | 1) {
    const ordered = [...sections].sort((a, b) => a.order - b.order);
    const idx = ordered.findIndex((s) => s.id === sectionId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
    const [removed] = ordered.splice(idx, 1);
    ordered.splice(swapIdx, 0, removed);
    setSections(ordered.map((s, i) => ({ ...s, order: i })));
  }

  function handleAddSocialLogo(e: FormEvent) {
    e.preventDefault();
    if (!profile || !background) return;
    const label = newSocialLabel.trim() || 'Tautan';
    const nextItem: SocialLogoItem = {
      id: `soc-${Date.now().toString(36)}`,
      label,
      url: newSocialUrl.trim() || '#',
      iconUrl: newSocialIconUrl,
      presetIcon: newSocialIconUrl ? 'custom' : newSocialPreset,
      active: true,
      clicks: 0,
      order: socialLinks.length,
    };
    const nextSocial = [...socialLinks, nextItem];
    setSocialLinks(nextSocial);
    setNewSocialLabel('');
    setNewSocialUrl('');
    setNewSocialIconUrl('');
    void persistConfig(
      profile,
      background,
      sections,
      links,
      'Logo bawah baru berhasil ditambahkan.',
      nextSocial
    );
  }

  function moveSocialLogo(socialId: string, direction: -1 | 1) {
    const ordered = [...socialLinks].sort((a, b) => a.order - b.order);
    const idx = ordered.findIndex((s) => s.id === socialId);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
    const [removed] = ordered.splice(idx, 1);
    ordered.splice(swapIdx, 0, removed);
    setSocialLinks(ordered.map((s, i) => ({ ...s, order: i })));
  }

  async function handleResetAnalytics() {
    setErrorMsg('');
    try {
      const res = await fetch('/api/admin/analytics/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        setErrorMsg('Gagal mereset analitik.');
        return;
      }
      await fetchAdminState();
      showToast('Data analitik klik berhasil direset.');
    } catch {
      setErrorMsg('Kesalahan jaringan.');
    }
  }

  async function handleChangePasscode(e: FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    const cur = currentPasscode.trim();
    const next = newPasscode.trim();
    const confirm = confirmPasscode.trim();

    if (!cur) {
      setErrorMsg('Masukkan passcode saat ini terlebih dahulu.');
      return;
    }
    if (next.length < 3 || next.length > 64) {
      setErrorMsg('Passcode baru harus 3 hingga 64 karakter.');
      return;
    }
    if (next !== confirm) {
      setErrorMsg('Konfirmasi passcode baru tidak cocok.');
      return;
    }

    setPasscodeSaving(true);
    try {
      const res = await fetch('/api/admin/passcode', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPasscode: cur,
          newPasscode: next,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      const data = contentType.includes('application/json')
        ? ((await res.json()) as { error?: string })
        : {};

      if (!res.ok) {
        if (
          res.status === 401 &&
          (data.error === 'Unauthorized' || data.error === 'Session expired or invalid')
        ) {
          onLogout();
          return;
        }
        setErrorMsg(data.error || 'Gagal mengganti passcode.');
        return;
      }

      setCurrentPasscode('');
      setNewPasscode('');
      setConfirmPasscode('');
      setShowCurrentPass(false);
      setShowNewPass(false);
      setShowConfirmPass(false);
      showToast('Passcode admin berhasil diperbarui dan langsung aktif untuk login berikutnya.');
    } catch {
      setErrorMsg('Gagal terhubung ke server saat mengganti passcode.');
    } finally {
      setPasscodeSaving(false);
    }
  }

  const totalClicks = links.reduce((sum, l) => sum + l.clicks, 0);
  const ctrPercent =
    pageViews > 0 ? Math.round((totalClicks / pageViews) * 1000) / 10 : 0;
  const sortedLinksByClicks = [...links].sort((a, b) => b.clicks - a.clicks);
  const maxClicks = Math.max(1, ...links.map((l) => l.clicks));

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[92vh] flex flex-col bg-slate-950/95 text-slate-100 border border-white/15 rounded-3xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Admin Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10 shrink-0">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white">
              Admin Halaman Hotel
            </h2>
            <p className="text-xs text-slate-400">
              Atur tampilan awal, background video, menu link, dan pantau jumlah klik
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLogout}
              title="Keluar Sesi Admin"
              className="h-10 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup Admin Panel"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-white/10 flex items-center gap-2 overflow-x-auto shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'home'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <Film className="w-4 h-4" />
            Halaman Awal & Video
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('links')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'links'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <Layers className="w-4 h-4" />
            Menu & Link ({links.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('social')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'social'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <Globe className="w-4 h-4" />
            Ikon Sosmed ({socialLinks.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'media'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <HardDrive className="w-4 h-4" />
            Media Drive ({mediaAssets.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('analytics');
              void fetchAdminState();
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'analytics'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            Analitik Klik
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('passcode');
              setErrorMsg('');
            }}
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'passcode'
                ? 'bg-white text-slate-950'
                : 'bg-white/8 text-slate-300 hover:bg-white/15'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            Ubah Pass
          </button>
        </div>

        {/* Feedback Banners */}
        {(toast || errorMsg) && (
          <div className="px-5 pt-3 shrink-0">
            {toast && (
              <div className="px-4 py-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-medium flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>{toast}</span>
              </div>
            )}
            {errorMsg && (
              <div className="px-4 py-2.5 rounded-xl bg-rose-500/20 border border-rose-400/30 text-rose-200 text-xs font-medium">
                {errorMsg}
              </div>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {loading || !profile || !background ? (
            <div className="py-16 text-center text-sm text-slate-400">
              Memuat konfigurasi hotel...
            </div>
          ) : (
            <>
              <FirebaseConnectionBanner
                profile={profile}
                background={background}
                links={links}
                socialLinks={socialLinks}
                migrating={migratingMedia}
                onMigrateAll={() => void handleMigrateAllMedia(false)}
              />

              {/* TAB 1: HOME PROFILE & VIDEO BACKGROUND */}
              {activeTab === 'home' && (
                <div className="space-y-6">
                  {/* Video & Image Background Card */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          Background Halaman Awal
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Gunakan foto atau unggah video MP4/WebM sebagai latar belakang bergerak.
                        </p>
                      </div>
                      <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-white/10">
                        <button
                          type="button"
                          onClick={() =>
                            setBackground({ ...background, mode: 'image' })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                            background.mode === 'image'
                              ? 'bg-white text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          Gambar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setBackground({ ...background, mode: 'video' })
                          }
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                            background.mode === 'video'
                              ? 'bg-white text-slate-950'
                              : 'text-slate-300 hover:text-white'
                          }`}
                        >
                          <Film className="w-3.5 h-3.5" />
                          Video
                        </button>
                      </div>
                    </div>

                    {/* Video Upload Box */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-2.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Upload Video Background (MP4 / WebM / MOV, max 80MB)
                        </label>
                        <label className="flex flex-col items-center justify-center gap-2 p-4 rounded-xl border border-dashed border-white/25 bg-white/[0.03] hover:bg-white/[0.07] transition-colors cursor-pointer text-center">
                          <Upload className="w-5 h-5 text-sky-300" />
                          <span className="text-xs font-medium text-white">
                            {videoUploading
                              ? `Mengunggah Video... ${videoProgress}%`
                              : 'Pilih File Video dari Perangkat'}
                          </span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
                            onChange={(e) => void handleVideoUpload(e)}
                            disabled={videoUploading}
                            className="hidden"
                          />
                        </label>

                        {videoUploading && (
                          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full bg-sky-400 transition-all duration-150"
                              style={{ width: `${videoProgress}%` }}
                            />
                          </div>
                        )}

                        {background.videoUrl && (
                          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/8 text-xs">
                            <span className="truncate text-emerald-300">
                              Video aktif: {background.videoUrl.split('/').pop()}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setBackground({
                                  ...background,
                                  videoUrl: '',
                                  mode: 'image',
                                })
                              }
                              className="text-rose-300 hover:text-rose-200 font-medium shrink-0 cursor-pointer"
                            >
                              Hapus
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Preview & Image Upload */}
                      <div className="space-y-2.5">
                        <label className="block text-xs font-semibold text-slate-300">
                          Pratinjau Background Saat Ini
                        </label>
                        <div className="relative h-32 rounded-xl overflow-hidden border border-white/15 bg-slate-900">
                          {background.mode === 'video' && background.videoUrl ? (
                            <ResolvedVideo
                              key={background.videoUrl}
                              src={background.videoUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ResolvedImg
                              key={background.imageUrl}
                              src={background.imageUrl}
                              alt="Preview background"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div
                            className="absolute inset-0 bg-slate-950"
                            style={{ opacity: background.overlayOpacity / 100 }}
                          />
                          <div className="absolute bottom-2 left-2.5 text-[11px] font-medium text-white/90">
                            Mode: {background.mode === 'video' ? 'Video Looping' : 'Foto Latar'}
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer transition-colors">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>
                            {imageUploading ? 'Mengunggah...' : 'Ganti Foto Latar'}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => void handleImageUpload(e, 'bgImage')}
                            disabled={imageUploading}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    {/* Blur & Overlay Sliders */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/10">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-300">Tingkat Blur Background</span>
                          <span className="font-mono-tabular text-white">
                            {background.blurAmount}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={20}
                          value={background.blurAmount}
                          onChange={(e) =>
                            setBackground({
                              ...background,
                              blurAmount: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-300">Gelap Overlay (Kontras Teks)</span>
                          <span className="font-mono-tabular text-white">
                            {background.overlayOpacity}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={15}
                          max={80}
                          value={background.overlayOpacity}
                          onChange={(e) =>
                            setBackground({
                              ...background,
                              overlayOpacity: Number(e.target.value),
                            })
                          }
                          className="w-full accent-sky-400"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Hotel Identity Fields */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                    <h3 className="text-sm font-bold text-white">
                      Identitas & Teks Halaman Awal
                    </h3>

                    <div className="flex items-center gap-4">
                      {profile.avatarUrl ? (
                        <ResolvedImg
                          key={profile.avatarUrl}
                          src={profile.avatarUrl}
                          alt="Avatar Hotel"
                          className="w-16 h-16 rounded-full object-cover border border-white/25 shrink-0"
                        />
                      ) : (
                        <div className="w-16 h-16 rounded-full bg-white/10 border border-white/25 flex items-center justify-center text-base font-bold text-white shrink-0">
                          {`${profile.brandPrimary} ${profile.brandSecondary}`
                            .trim()
                            .split(/\s+/)
                            .filter(Boolean)
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join('')
                            .toUpperCase() || 'HT'}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer transition-colors">
                          {imageUploading
                            ? 'Mengunggah...'
                            : 'Upload Logo / Foto Profil Hotel'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) => void handleImageUpload(e, 'avatar')}
                            disabled={imageUploading}
                            className="hidden"
                          />
                        </label>
                        {profile.avatarUrl && (
                          <button
                            type="button"
                            onClick={() => setProfile({ ...profile, avatarUrl: '' })}
                            className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-xs font-medium text-rose-200 cursor-pointer"
                          >
                            Hapus Foto
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Title Display Mode: Text vs Image Logo */}
                    <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-white">
                            Tampilan Judul / Nama Hotel
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Pilih teks biasa atau unggah gambar logo tulisan (PNG transparan disarankan).
                          </p>
                        </div>
                        <div className="flex items-center p-1 rounded-xl bg-slate-900 border border-white/10">
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({ ...profile, headerMode: 'text' })
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              profile.headerMode !== 'image'
                                ? 'bg-white text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Teks
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setProfile({ ...profile, headerMode: 'image' })
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                              profile.headerMode === 'image'
                                ? 'bg-white text-slate-950'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            Gambar Logo
                          </button>
                        </div>
                      </div>

                      {profile.headerMode === 'image' ? (
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                              <Upload className="w-3.5 h-3.5" />
                              <span>
                                {imageUploading
                                  ? 'Mengunggah...'
                                  : 'Upload Gambar Judul / Wordmark'}
                              </span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={(e) => void handleImageUpload(e, 'brandLogo')}
                                disabled={imageUploading}
                                className="hidden"
                              />
                            </label>
                            {profile.brandLogoUrl && (
                              <button
                                type="button"
                                onClick={() =>
                                  setProfile({
                                    ...profile,
                                    brandLogoUrl: '',
                                    headerMode: 'text',
                                  })
                                }
                                className="text-xs text-rose-300 hover:text-rose-200 font-medium cursor-pointer"
                              >
                                Hapus Gambar Logo
                              </button>
                            )}
                          </div>

                          {profile.brandLogoUrl ? (
                            <div className="p-4 rounded-xl bg-slate-900/90 border border-white/10 flex items-center justify-center">
                              <ResolvedImg
                                key={profile.brandLogoUrl}
                                src={profile.brandLogoUrl}
                                alt={`${profile.brandPrimary} ${profile.brandSecondary}`}
                                className="max-h-16 w-auto object-contain"
                              />
                            </div>
                          ) : (
                            <p className="text-xs text-amber-300/90">
                              Unggah gambar logo tulisan terlebih dahulu sebelum menyimpan mode Gambar Logo.
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs text-slate-300 mb-1">
                              Nama Utama (Tebal)
                            </label>
                            <input
                              type="text"
                              value={profile.brandPrimary}
                              onChange={(e) =>
                                setProfile({ ...profile, brandPrimary: e.target.value })
                              }
                              className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs text-slate-300 mb-1">
                              Nama Lanjutan (Tipis)
                            </label>
                            <input
                              type="text"
                              value={profile.brandSecondary}
                              onChange={(e) =>
                                setProfile({ ...profile, brandSecondary: e.target.value })
                              }
                              className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Subjudul / Lokasi (Opsional)
                        </label>
                        <input
                          type="text"
                          value={profile.subtitle}
                          onChange={(e) =>
                            setProfile({ ...profile, subtitle: e.target.value })
                          }
                          placeholder="Kosongkan jika tidak diperlukan"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Domain Publik (Untuk Info & Share)
                        </label>
                        <input
                          type="url"
                          value={profile.publicDomain || ''}
                          onChange={(e) =>
                            setProfile({ ...profile, publicDomain: e.target.value })
                          }
                          placeholder="https://grandqinhotelbanjarbaru.lovable.app"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-slate-300 mb-1">
                        Tagline / Deskripsi Singkat
                      </label>
                      <textarea
                        rows={2}
                        value={profile.tagline}
                        onChange={(e) =>
                          setProfile({ ...profile, tagline: e.target.value })
                        }
                        className="w-full rounded-xl bg-white/10 border border-white/15 p-3 text-sm text-white resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Alamat Hotel
                        </label>
                        <input
                          type="text"
                          value={profile.hotelAddress}
                          onChange={(e) =>
                            setProfile({ ...profile, hotelAddress: e.target.value })
                          }
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Telepon / WhatsApp
                        </label>
                        <input
                          type="text"
                          value={profile.hotelPhone}
                          onChange={(e) =>
                            setProfile({ ...profile, hotelPhone: e.target.value })
                          }
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Email Resmi
                        </label>
                        <input
                          type="email"
                          value={profile.hotelEmail}
                          onChange={(e) =>
                            setProfile({ ...profile, hotelEmail: e.target.value })
                          }
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-xs text-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistConfig(profile, background, sections, links)
                      }
                      className="h-11 px-6 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Menyimpan...' : 'Simpan Halaman Awal'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 2: MENU & LINKS */}
              {activeTab === 'links' && (
                <div className="space-y-6">
                  {/* Add Section */}
                  <form
                    onSubmit={handleAddSection}
                    className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
                  >
                    <div className="flex-1">
                      <label className="block text-xs font-semibold text-slate-300 mb-1">
                        Tambah Kategori Menu Baru
                      </label>
                      <input
                        type="text"
                        value={newSectionTitle}
                        onChange={(e) => setNewSectionTitle(e.target.value)}
                        placeholder="Contoh: Meeting & Wedding"
                        className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      Tambah Kategori
                    </button>
                  </form>

                  {/* Add Link Form */}
                  <form
                    onSubmit={handleAddLink}
                    className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3"
                  >
                    <h3 className="text-sm font-bold text-white">
                      Tambah Tombol Menu Baru
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Kategori
                        </label>
                        <select
                          value={newLinkSectionId}
                          onChange={(e) => setNewLinkSectionId(e.target.value)}
                          className="w-full h-10 rounded-xl bg-slate-900 border border-white/15 px-3 text-sm text-white"
                        >
                          {sections.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.title || '(Tanpa Judul Kategori)'}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Judul Tombol
                        </label>
                        <input
                          type="text"
                          required
                          value={newLinkTitle}
                          onChange={(e) => setNewLinkTitle(e.target.value)}
                          placeholder="Contoh: Promo Akhir Pekan 30%"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          URL Tujuan (https://..., mailto:..., tel:..., atau #info)
                        </label>
                        <input
                          type="text"
                          value={newLinkUrl}
                          onChange={(e) => setNewLinkUrl(e.target.value)}
                          placeholder="https://booking.hotel.com"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Deskripsi Singkat (Opsional)
                        </label>
                        <input
                          type="text"
                          value={newLinkDesc}
                          onChange={(e) => setNewLinkDesc(e.target.value)}
                          placeholder="Keterangan singkat saat detail dibuka"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {newLinkThumb ? (
                        <ResolvedImg
                          key={newLinkThumb}
                          src={newLinkThumb}
                          alt="Thumbnail terpilih"
                          className="w-10 h-10 rounded-full object-cover border border-white/25"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center">
                          <ImageIcon className="w-4 h-4 text-slate-300" />
                        </div>
                      )}
                      <select
                        value={newLinkThumb}
                        onChange={(e) => setNewLinkThumb(e.target.value)}
                        className="h-9 rounded-xl bg-slate-900 border border-white/15 px-3 text-xs text-white"
                      >
                        <option value="">Tanpa Gambar (Ikon Otomatis)</option>
                        {mediaAssets
                          .filter((a) => a.kind === 'image')
                          .map((a) => (
                            <option key={a.id} value={a.downloadUrl}>
                              Google Drive: {a.name}
                            </option>
                          ))}
                        {PRESET_IMAGES.map((p) => (
                          <option key={p.url} value={p.url}>
                            Preset: {p.label}
                          </option>
                        ))}
                      </select>
                      <label className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload Ikon
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleImageUpload(e, 'newLinkThumb')}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="submit"
                        className="ml-auto h-10 px-5 rounded-xl bg-white text-slate-950 font-semibold text-xs hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Tambah Menu
                      </button>
                    </div>
                  </form>

                  {/* Sections & Links List */}
                  <div className="space-y-4">
                    {sections.map((section, secIdx) => {
                      const sectionLinks = links
                        .filter((l) => l.sectionId === section.id)
                        .sort((a, b) => a.order - b.order);

                      return (
                        <div
                          key={section.id}
                          className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="relative flex-1 min-w-[200px]">
                              <Pencil
                                className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                                aria-hidden="true"
                              />
                              <input
                                type="text"
                                aria-label={`Edit nama kategori ${section.title}`}
                                value={section.title}
                                onChange={(e) =>
                                  setSections((prev) =>
                                    prev.map((s) =>
                                      s.id === section.id
                                        ? { ...s, title: e.target.value }
                                        : s
                                    )
                                  )
                                }
                                placeholder="Nama kategori..."
                                className="w-full h-10 rounded-xl bg-white/8 border border-white/15 focus:border-sky-400 pl-9 pr-3 text-sm font-bold text-white focus:outline-none transition-colors"
                              />
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={secIdx === 0}
                                onClick={() => moveSection(section.id, -1)}
                                aria-label="Geser kategori ke atas"
                                className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={secIdx === sections.length - 1}
                                onClick={() => moveSection(section.id, 1)}
                                aria-label="Geser kategori ke bawah"
                                className="w-9 h-9 rounded-xl bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void persistConfig(
                                    profile,
                                    background,
                                    sections,
                                    links,
                                    `Kategori "${section.title}" disimpan.`
                                  )
                                }
                                className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                              >
                                <Save className="w-3.5 h-3.5" />
                                Simpan
                              </button>
                              {sections.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSection(section.id)}
                                  className="h-9 px-2.5 rounded-xl text-xs text-rose-300 hover:text-rose-200 bg-rose-500/10 hover:bg-rose-500/20 cursor-pointer"
                                >
                                  Hapus
                                </button>
                              )}
                            </div>
                          </div>

                          {sectionLinks.length === 0 ? (
                            <p className="text-xs text-slate-400 py-2">
                              Belum ada tombol di kategori ini.
                            </p>
                          ) : (
                            <div className="space-y-2.5">
                              {sectionLinks.map((link, idx) => (
                                <div
                                  key={link.id}
                                  className="p-3 rounded-xl bg-slate-900/80 border border-white/10 space-y-2.5"
                                >
                                  <div className="flex items-center gap-2.5">
                                    <label
                                      title="Klik untuk unggah ikon/foto tombol"
                                      className="relative cursor-pointer shrink-0 group"
                                    >
                                      {link.thumbnailUrl ? (
                                        <ResolvedImg
                                          key={link.thumbnailUrl}
                                          src={link.thumbnailUrl}
                                          alt={link.title}
                                          className="w-10 h-10 rounded-full object-cover border border-white/20"
                                        />
                                      ) : (
                                        <div className="w-10 h-10 rounded-full bg-white/10 border border-white/20 flex items-center justify-center">
                                          <ImageIcon className="w-4 h-4 text-slate-300" />
                                        </div>
                                      )}
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={(e) =>
                                          void handleImageUpload(e, link.id)
                                        }
                                        disabled={imageUploading}
                                        className="hidden"
                                      />
                                    </label>

                                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      <input
                                        type="text"
                                        value={link.title}
                                        onChange={(e) =>
                                          setLinks((prev) =>
                                            prev.map((l) =>
                                              l.id === link.id
                                                ? { ...l, title: e.target.value }
                                                : l
                                            )
                                          )
                                        }
                                        className="h-9 rounded-lg bg-white/8 border border-white/10 px-2.5 text-xs font-semibold text-white"
                                      />
                                      <input
                                        type="text"
                                        value={link.url}
                                        onChange={(e) =>
                                          setLinks((prev) =>
                                            prev.map((l) =>
                                              l.id === link.id
                                                ? { ...l, url: e.target.value }
                                                : l
                                            )
                                          )
                                        }
                                        className="h-9 rounded-lg bg-white/8 border border-white/10 px-2.5 text-xs text-slate-200"
                                      />
                                    </div>

                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() => moveLink(link.id, -1)}
                                        aria-label="Geser ke atas"
                                        className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowUp className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === sectionLinks.length - 1}
                                        onClick={() => moveLink(link.id, 1)}
                                        aria-label="Geser ke bawah"
                                        className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                                      >
                                        <ArrowDown className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLinks((prev) =>
                                            prev.map((l) =>
                                              l.id === link.id
                                                ? { ...l, active: !l.active }
                                                : l
                                            )
                                          )
                                        }
                                        title={link.active ? 'Tampil' : 'Disembunyikan'}
                                        className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                                          link.active
                                            ? 'bg-emerald-500/20 text-emerald-300'
                                            : 'bg-white/8 text-slate-400'
                                        }`}
                                      >
                                        {link.active ? (
                                          <Eye className="w-3.5 h-3.5" />
                                        ) : (
                                          <EyeOff className="w-3.5 h-3.5" />
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLinks((prev) =>
                                            prev.filter((l) => l.id !== link.id)
                                          )
                                        }
                                        aria-label="Hapus tombol"
                                        className="w-8 h-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>

                                  <input
                                    type="text"
                                    value={link.description}
                                    onChange={(e) =>
                                      setLinks((prev) =>
                                        prev.map((l) =>
                                          l.id === link.id
                                            ? { ...l, description: e.target.value }
                                            : l
                                        )
                                      )
                                    }
                                    placeholder="Deskripsi detail (opsional, tampil saat detail/pop-up dibuka)"
                                    className="w-full h-8 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-slate-300"
                                  />

                                  {/* Optional Pop-up Package Choices Editor */}
                                  <div className="pt-1.5 border-t border-white/8 space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-medium text-slate-400">
                                        Pilihan Pop-up Paket ({link.subLinks?.length || 0})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setLinks((prev) =>
                                            prev.map((l) =>
                                              l.id === link.id
                                                ? {
                                                    ...l,
                                                    subLinks: [
                                                      ...(l.subLinks || []),
                                                      {
                                                        id: `sub-${Date.now().toString(36)}`,
                                                        title: 'Pilihan Paket Baru',
                                                        url: 'https://',
                                                      },
                                                    ],
                                                  }
                                                : l
                                            )
                                          )
                                        }
                                        className="text-[11px] text-sky-300 hover:text-sky-200 font-medium cursor-pointer"
                                      >
                                        + Tambah Pilihan Pop-up
                                      </button>
                                    </div>

                                    {(link.subLinks || []).map((sub) => (
                                      <div
                                        key={sub.id}
                                        className="flex items-center gap-2 pl-2"
                                      >
                                        <input
                                          type="text"
                                          value={sub.title}
                                          onChange={(e) =>
                                            setLinks((prev) =>
                                              prev.map((l) =>
                                                l.id === link.id
                                                  ? {
                                                      ...l,
                                                      subLinks: (l.subLinks || []).map((s) =>
                                                        s.id === sub.id
                                                          ? { ...s, title: e.target.value }
                                                          : s
                                                      ),
                                                    }
                                                  : l
                                              )
                                            )
                                          }
                                          placeholder="Nama paket"
                                          className="flex-1 h-8 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-white"
                                        />
                                        <input
                                          type="text"
                                          value={sub.url}
                                          onChange={(e) =>
                                            setLinks((prev) =>
                                              prev.map((l) =>
                                                l.id === link.id
                                                  ? {
                                                      ...l,
                                                      subLinks: (l.subLinks || []).map((s) =>
                                                        s.id === sub.id
                                                          ? { ...s, url: e.target.value }
                                                          : s
                                                      ),
                                                    }
                                                  : l
                                              )
                                            )
                                          }
                                          placeholder="https://..."
                                          className="flex-1 h-8 rounded-lg bg-white/5 border border-white/10 px-2.5 text-xs text-slate-200"
                                        />
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setLinks((prev) =>
                                              prev.map((l) =>
                                                l.id === link.id
                                                  ? {
                                                      ...l,
                                                      subLinks: (l.subLinks || []).filter(
                                                        (s) => s.id !== sub.id
                                                      ),
                                                    }
                                                  : l
                                              )
                                            )
                                          }
                                          aria-label="Hapus pilihan pop-up"
                                          className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                                        >
                                          <Trash2 className="w-3 h-3" />
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistConfig(profile, background, sections, links)
                      }
                      className="h-11 px-6 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Menyimpan...' : 'Simpan Susunan Menu'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3: BOTTOM SOCIAL / CUSTOM LOGOS */}
              {activeTab === 'social' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleAddSocialLogo}
                    className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-white">
                        Tambah Logo Bawah Baru
                      </h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Unggah gambar logo Anda sendiri (PNG transparan disarankan) atau pilih ikon bawaan, lalu atur link tujuannya.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Nama / Label Logo
                        </label>
                        <input
                          type="text"
                          required
                          value={newSocialLabel}
                          onChange={(e) => setNewSocialLabel(e.target.value)}
                          placeholder="Contoh: WhatsApp / Instagram"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-300 mb-1">
                          Link Tujuan (https://..., mailto:..., tel:...)
                        </label>
                        <input
                          type="text"
                          required
                          value={newSocialUrl}
                          onChange={(e) => setNewSocialUrl(e.target.value)}
                          placeholder="https://wa.me/628123456789"
                          className="w-full h-10 rounded-xl bg-white/10 border border-white/15 px-3 text-sm text-white"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="w-11 h-11 rounded-xl bg-slate-900 border border-white/15 flex items-center justify-center shrink-0">
                        {newSocialIconUrl ? (
                          <ResolvedImg
                            key={newSocialIconUrl}
                            src={newSocialIconUrl}
                            alt="Preview logo"
                            className="w-7 h-7 object-contain"
                          />
                        ) : (
                          <SocialPresetSvg
                            preset={newSocialPreset}
                            className="w-6 h-6 text-white"
                          />
                        )}
                      </div>

                      <select
                        value={newSocialIconUrl ? 'custom' : newSocialPreset}
                        onChange={(e) => {
                          const val = e.target.value as SocialPresetIcon;
                          setNewSocialPreset(val);
                          if (val !== 'custom') setNewSocialIconUrl('');
                        }}
                        className="h-9 rounded-xl bg-slate-900 border border-white/15 px-3 text-xs text-white"
                      >
                        <option value="whatsapp">Ikon: WhatsApp</option>
                        <option value="website">Ikon: Website</option>
                        <option value="tiktok">Ikon: TikTok</option>
                        <option value="facebook">Ikon: Facebook</option>
                        <option value="instagram">Ikon: Instagram</option>
                        <option value="email">Ikon: Email</option>
                        <option value="phone">Ikon: Telepon</option>
                        {newSocialIconUrl && (
                          <option value="custom">Logo Upload Sendiri</option>
                        )}
                      </select>

                      <label className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {imageUploading ? 'Mengunggah...' : 'Upload Logo Sendiri'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleImageUpload(e, 'newSocialIcon')}
                          disabled={imageUploading}
                          className="hidden"
                        />
                      </label>

                      <button
                        type="submit"
                        className="ml-auto h-10 px-5 rounded-xl bg-white text-slate-950 font-semibold text-xs hover:bg-slate-100 flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        Tambah Logo
                      </button>
                    </div>
                  </form>

                  {/* List of Social Logos */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.03] border border-white/10 space-y-3">
                    <h3 className="text-sm font-bold text-white">
                      Daftar Ikon Media Sosial & Kontak Resmi
                    </h3>

                    {socialLinks.length === 0 ? (
                      <p className="text-xs text-slate-400 py-3">
                        Belum ada logo di bagian bawah.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {socialLinks.map((item, idx) => (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl bg-slate-900/80 border border-white/10 flex flex-col sm:flex-row sm:items-center gap-3"
                          >
                            <div className="flex items-center gap-2.5 shrink-0">
                              <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center">
                                {item.iconUrl ? (
                                  <ResolvedImg
                                    key={item.iconUrl}
                                    src={item.iconUrl}
                                    alt={item.label}
                                    className="w-7 h-7 object-contain"
                                  />
                                ) : (
                                  <SocialPresetSvg
                                    preset={item.presetIcon}
                                    className="w-6 h-6 text-white"
                                  />
                                )}
                              </div>

                              <label className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer">
                                <Upload className="w-3.5 h-3.5" />
                                <span>Upload Logo</span>
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={(e) =>
                                    void handleImageUpload(e, `social:${item.id}`)
                                  }
                                  disabled={imageUploading}
                                  className="hidden"
                                />
                              </label>
                            </div>

                            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <input
                                type="text"
                                value={item.label}
                                onChange={(e) =>
                                  setSocialLinks((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? { ...s, label: e.target.value }
                                        : s
                                    )
                                  )
                                }
                                placeholder="Label"
                                className="h-9 rounded-lg bg-white/8 border border-white/10 px-2.5 text-xs font-semibold text-white"
                              />
                              <input
                                type="text"
                                value={item.url}
                                onChange={(e) =>
                                  setSocialLinks((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? { ...s, url: e.target.value }
                                        : s
                                    )
                                  )
                                }
                                placeholder="https://..."
                                className="h-9 rounded-lg bg-white/8 border border-white/10 px-2.5 text-xs text-slate-200"
                              />
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveSocialLogo(item.id, -1)}
                                aria-label="Geser ke kiri"
                                className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === socialLinks.length - 1}
                                onClick={() => moveSocialLogo(item.id, 1)}
                                aria-label="Geser ke kanan"
                                className="w-8 h-8 rounded-lg bg-white/8 hover:bg-white/15 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSocialLinks((prev) =>
                                    prev.map((s) =>
                                      s.id === item.id
                                        ? { ...s, active: !s.active }
                                        : s
                                    )
                                  )
                                }
                                title={item.active ? 'Tampil' : 'Disembunyikan'}
                                className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                                  item.active
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-white/8 text-slate-400'
                                }`}
                              >
                                {item.active ? (
                                  <Eye className="w-3.5 h-3.5" />
                                ) : (
                                  <EyeOff className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setSocialLinks((prev) =>
                                    prev.filter((s) => s.id !== item.id)
                                  )
                                }
                                aria-label="Hapus logo"
                                className="w-8 h-8 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void persistConfig(
                          profile,
                          background,
                          sections,
                          links,
                          'Logo bawah berhasil disimpan.',
                          socialLinks
                        )
                      }
                      className="h-11 px-6 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 flex items-center gap-2 transition-colors cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {saving ? 'Menyimpan...' : 'Simpan Logo Bawah'}
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 3.5: GOOGLE DRIVE MEDIA LIBRARY */}
              {activeTab === 'media' && (
                <FirebaseMediaTab
                  assets={mediaAssets}
                  loadingAssets={loadingMediaAssets}
                  imageUploading={imageUploading}
                  videoUploading={videoUploading}
                  videoProgress={videoProgress}
                  migrating={migratingMedia}
                  onRefreshAssets={() => void refreshDriveAssets()}
                  onUploadImage={(e) => void handleImageUpload(e, 'library')}
                  onUploadVideo={(e) => void handleVideoUpload(e, 'library')}
                  onMigrateAllAndPresets={() => void handleMigrateAllMedia(true)}
                  onApplyAsset={(asset, slot) => void handleApplyMediaAsset(asset, slot)}
                  onDeleteAsset={(asset) => handleDeleteMediaAsset(asset)}
                />
              )}

              {/* TAB 4: CLICK ANALYTICS */}
              {activeTab === 'analytics' && (
                <div className="space-y-6">
                  {/* Top KPI Summary */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                      <p className="text-xs text-slate-400">Total Kunjungan Halaman</p>
                      <p className="text-2xl font-bold font-mono-tabular text-white mt-1">
                        {pageViews.toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                      <p className="text-xs text-slate-400">Total Klik Semua Tombol</p>
                      <p className="text-2xl font-bold font-mono-tabular text-sky-300 mt-1">
                        {totalClicks.toLocaleString('id-ID')}
                      </p>
                    </div>
                    <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10">
                      <p className="text-xs text-slate-400">Rasio Klik (CTR)</p>
                      <p className="text-2xl font-bold font-mono-tabular text-emerald-300 mt-1">
                        {ctrPercent}%
                      </p>
                    </div>
                  </div>

                  {/* Per-Button Click Breakdown */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-white">
                          Jumlah Klik Setiap Tombol Menu
                        </h3>
                        <p className="text-xs text-slate-400 mt-0.5">
                          Diurutkan dari tombol yang paling banyak diklik pengunjung
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleResetAnalytics()}
                        className="h-9 px-3 rounded-xl bg-white/10 hover:bg-rose-500/20 hover:text-rose-200 text-xs font-medium text-slate-300 flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Reset Angka
                      </button>
                    </div>

                    <div className="space-y-3">
                      {sortedLinksByClicks.map((item) => {
                        const secTitle =
                          sections.find((s) => s.id === item.sectionId)?.title ||
                          'Menu';
                        const share =
                          totalClicks > 0
                            ? Math.round((item.clicks / totalClicks) * 100)
                            : 0;
                        const barWidth = Math.round((item.clicks / maxClicks) * 100);

                        return (
                          <div key={item.id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-3 text-xs">
                              <div className="flex items-center gap-2.5 min-w-0">
                                {item.thumbnailUrl ? (
                                  <ResolvedImg
                                    src={item.thumbnailUrl}
                                    alt={item.title}
                                    className="w-7 h-7 rounded-full object-cover border border-white/15 shrink-0"
                                  />
                                ) : (
                                  <div className="w-7 h-7 rounded-full bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                                    <ImageIcon className="w-3.5 h-3.5 text-slate-300" />
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <p className="font-semibold text-white truncate">
                                    {item.title}
                                  </p>
                                  <p className="text-[11px] text-slate-400">
                                    {secTitle}
                                    {item.lastClickedAt &&
                                      ` · Terakhir diklik ${new Date(
                                        item.lastClickedAt
                                      ).toLocaleString('id-ID', {
                                        dateStyle: 'short',
                                        timeStyle: 'short',
                                      })}`}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <span className="font-mono-tabular font-bold text-sm text-white">
                                  {item.clicks}
                                </span>
                                <span className="text-[11px] text-slate-400 ml-1.5 font-mono-tabular">
                                  ({share}%)
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-2 rounded-full bg-white/8 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-sky-400/90 transition-all duration-300"
                                style={{ width: `${item.clicks > 0 ? Math.max(4, barWidth) : 0}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Bottom Social Logos Click Summary */}
                  {socialLinks.length > 0 && (
                    <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                      <h3 className="text-sm font-bold text-white">
                        Klik Logo Bagian Bawah
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {socialLinks.map((item) => (
                          <div
                            key={item.id}
                            className="p-3 rounded-xl bg-slate-900/70 border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {item.iconUrl ? (
                                <ResolvedImg
                                  src={item.iconUrl}
                                  alt={item.label}
                                  className="w-5 h-5 object-contain shrink-0"
                                />
                              ) : (
                                <SocialPresetSvg
                                  preset={item.presetIcon}
                                  className="w-4 h-4 text-slate-200 shrink-0"
                                />
                              )}
                              <span className="text-xs font-medium text-slate-200 truncate">
                                {item.label}
                              </span>
                            </div>
                            <span className="font-mono-tabular text-sm font-bold text-white shrink-0">
                              {item.clicks}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Subscribers List */}
                  <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        Daftar Email Subscribe ({subscribers.length})
                      </h3>
                    </div>
                    {subscribers.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        Belum ada pengunjung yang berlangganan via tombol Subscribe.
                      </p>
                    ) : (
                      <div className="divide-y divide-white/10 max-h-40 overflow-y-auto">
                        {subscribers.map((sub) => (
                          <div
                            key={sub.id}
                            className="py-2 flex items-center justify-between text-xs"
                          >
                            <span className="text-slate-200">{sub.email}</span>
                            <span className="text-slate-400 font-mono-tabular">
                              {new Date(sub.createdAt).toLocaleDateString('id-ID')}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 5: CHANGE ADMIN PASSCODE */}
              {activeTab === 'passcode' && (
                <div className="space-y-5 max-w-xl mx-auto">
                  <div className="p-5 sm:p-6 rounded-2xl bg-white/[0.04] border border-white/10 space-y-5">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-400/25 flex items-center justify-center shrink-0">
                        <KeyRound className="w-5 h-5 text-sky-300" />
                      </div>
                      <div>
                        <h3 className="text-sm sm:text-base font-bold text-white">
                          Ubah Passcode Admin
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          Passcode baru yang disimpan di sini akan langsung aktif menggantikan passcode sebelumnya untuk login menu admin, tanpa perlu membuka atau mengubah variabel lingkungan.
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleChangePasscode} className="space-y-4">
                      <div>
                        <label
                          htmlFor="admin-current-passcode"
                          className="block text-xs font-medium text-slate-300 mb-1.5"
                        >
                          Passcode Saat Ini
                        </label>
                        <div className="relative">
                          <input
                            id="admin-current-passcode"
                            type={showCurrentPass ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={currentPasscode}
                            onChange={(e) => setCurrentPasscode(e.target.value)}
                            placeholder="Masukkan passcode yang sedang aktif"
                            className="w-full h-11 rounded-xl bg-white/10 border border-white/15 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowCurrentPass((v) => !v)}
                            aria-label={showCurrentPass ? 'Sembunyikan passcode' : 'Lihat passcode'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            {showCurrentPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-new-passcode"
                          className="block text-xs font-medium text-slate-300 mb-1.5"
                        >
                          Passcode Baru
                        </label>
                        <div className="relative">
                          <input
                            id="admin-new-passcode"
                            type={showNewPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            minLength={3}
                            maxLength={64}
                            value={newPasscode}
                            onChange={(e) => setNewPasscode(e.target.value)}
                            placeholder="Minimal 3 karakter (angka atau huruf)"
                            className="w-full h-11 rounded-xl bg-white/10 border border-white/15 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowNewPass((v) => !v)}
                            aria-label={showNewPass ? 'Sembunyikan passcode' : 'Lihat passcode'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            {showNewPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="admin-confirm-passcode"
                          className="block text-xs font-medium text-slate-300 mb-1.5"
                        >
                          Konfirmasi Passcode Baru
                        </label>
                        <div className="relative">
                          <input
                            id="admin-confirm-passcode"
                            type={showConfirmPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            minLength={3}
                            maxLength={64}
                            value={confirmPasscode}
                            onChange={(e) => setConfirmPasscode(e.target.value)}
                            placeholder="Ketik ulang passcode baru"
                            className="w-full h-11 rounded-xl bg-white/10 border border-white/15 pl-3.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPass((v) => !v)}
                            aria-label={showConfirmPass ? 'Sembunyikan passcode' : 'Lihat passcode'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 flex items-center justify-center cursor-pointer"
                          >
                            {showConfirmPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="pt-2 flex justify-end">
                        <button
                          type="submit"
                          disabled={passcodeSaving}
                          className="h-11 px-6 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 flex items-center gap-2 transition-colors cursor-pointer"
                        >
                          <Save className="w-4 h-4" />
                          {passcodeSaving ? 'Menyimpan...' : 'Simpan Passcode Baru'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
