import { useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  CloudUpload,
  Copy,
  Film,
  HardDrive,
  Image as ImageIcon,
  LogOut,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { isGoogleDriveMediaUrl } from '../lib/googleDriveMedia';
import type {
  BackgroundSettings,
  HotelLinkItem,
  HotelProfile,
  MediaAssetRecord,
  SocialLogoItem,
} from '../types';
import { useFirebase } from './FirebaseProvider';
import { ResolvedImg, ResolvedVideo } from './ResolvedMedia';

function GoogleGIcon() {
  return (
    <svg
      version="1.1"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 48 48"
      className="w-4 h-4 shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
      <path fill="none" d="M0 0h48v48H0z" />
    </svg>
  );
}

interface GoogleDriveBannerProps {
  profile: HotelProfile;
  background: BackgroundSettings;
  links: HotelLinkItem[];
  socialLinks: SocialLogoItem[];
  migrating: boolean;
  onMigrateAll: () => void;
}

export function FirebaseConnectionBanner({
  profile,
  background,
  links,
  socialLinks,
  migrating,
  onMigrateAll,
}: GoogleDriveBannerProps) {
  const {
    user,
    authReady,
    authBusy,
    authError,
    hasDriveAccess,
    signInWithGoogle,
    signOutFirebase,
  } = useFirebase();

  const pendingUrls = [
    profile.avatarUrl,
    profile.brandLogoUrl,
    background.imageUrl,
    background.videoUrl,
    ...links.map((l) => l.thumbnailUrl),
    ...socialLinks.map((s) => s.iconUrl),
  ].filter((url) => Boolean(url && !isGoogleDriveMediaUrl(url)));

  const needsTokenRefresh = Boolean(user && !hasDriveAccess);

  return (
    <div className="p-3.5 sm:p-4 rounded-2xl bg-sky-500/10 border border-sky-400/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
          <HardDrive className="w-4 h-4 text-sky-300" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs sm:text-sm font-bold text-white">
              Penyimpanan Google Drive (15 GB Gratis)
            </p>
            {hasDriveAccess ? (
              <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-semibold text-emerald-200">
                Terhubung
              </span>
            ) : needsTokenRefresh ? (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[11px] font-semibold text-amber-200">
                Perlu Izin Ulang
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/30 text-[11px] font-semibold text-amber-200">
                Belum Terhubung
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
            {hasDriveAccess
              ? `Akun ${user?.email || 'Google'} aktif. Foto & video MP4/WebM baru langsung tersimpan permanen di folder "Grand Qin Hotel Media" pada Google Drive Anda.`
              : needsTokenRefresh
                ? `Sesi ${user?.email || 'Google'} perlu diaktifkan ulang agar dapat mengunggah foto & video ke Google Drive.`
                : 'Foto & video tetap langsung tampil saat diunggah. Hubungkan akun Google Anda untuk menyimpan permanen di Google Drive 15 GB gratis.'}
          </p>
          {authError && (
            <p className="text-[11px] text-rose-300 mt-1">{authError}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {!authReady ? (
          <span className="text-xs text-slate-400">Memeriksa sesi...</span>
        ) : hasDriveAccess ? (
          <>
            {pendingUrls.length > 0 && (
              <button
                type="button"
                disabled={migrating}
                onClick={onMigrateAll}
                className="h-9 px-3 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-60 cursor-pointer transition-colors"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {migrating
                  ? 'Mengunggah ke Drive...'
                  : `Simpan ${pendingUrls.length} Media ke Drive`}
              </button>
            )}
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signOutFirebase()}
              className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Putuskan
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={authBusy}
            onClick={() => void signInWithGoogle()}
            className="h-9 px-3.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 border border-slate-200 font-semibold text-xs flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer transition-colors"
          >
            <GoogleGIcon />
            <span>
              {authBusy
                ? 'Menghubungkan...'
                : needsTokenRefresh
                  ? 'Aktifkan Sesi Google Drive'
                  : 'Sign in with Google'}
            </span>
          </button>
        )}
      </div>
    </div>
  );
}

interface FirebaseMediaTabProps {
  assets: MediaAssetRecord[];
  loadingAssets: boolean;
  imageUploading: boolean;
  videoUploading: boolean;
  videoProgress: number;
  migrating: boolean;
  onRefreshAssets: () => void;
  onUploadImage: (e: ChangeEvent<HTMLInputElement>) => void;
  onUploadVideo: (e: ChangeEvent<HTMLInputElement>) => void;
  onMigrateAllAndPresets: () => void;
  onApplyAsset: (
    asset: MediaAssetRecord,
    slot: 'bgImage' | 'bgVideo' | 'avatar' | 'brandLogo'
  ) => void;
  onDeleteAsset: (asset: MediaAssetRecord) => Promise<void> | void;
}

export function FirebaseMediaTab({
  assets,
  loadingAssets,
  imageUploading,
  videoUploading,
  videoProgress,
  migrating,
  onRefreshAssets,
  onUploadImage,
  onUploadVideo,
  onMigrateAllAndPresets,
  onApplyAsset,
  onDeleteAsset,
}: FirebaseMediaTabProps) {
  const { hasDriveAccess } = useFirebase();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MediaAssetRecord | null>(
    null
  );
  const [deleting, setDeleting] = useState(false);

  async function handleCopyUrl(asset: MediaAssetRecord) {
    try {
      await navigator.clipboard.writeText(asset.downloadUrl);
      setCopiedId(asset.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setCopiedId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDeleteAsset(pendingDelete);
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  function formatSize(bytes: number): string {
    if (!bytes || bytes <= 0) return 'Media';
    if (bytes >= 1024 * 1024) {
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  return (
    <div className="space-y-5">
      <div className="p-4 sm:p-5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">
              Galeri Media Permanen Google Drive (15 GB)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Semua foto & video latar MP4/WebM tersimpan di folder &ldquo;Grand Qin Hotel Media&rdquo; di Google Drive Anda.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {hasDriveAccess && (
              <button
                type="button"
                disabled={loadingAssets}
                onClick={onRefreshAssets}
                className="h-9 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${loadingAssets ? 'animate-spin' : ''}`}
                />
                Muat Ulang
              </button>
            )}
            <button
              type="button"
              disabled={!hasDriveAccess || migrating}
              onClick={onMigrateAllAndPresets}
              className="h-9 px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50 cursor-pointer transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {migrating
                ? 'Menyinkronkan Media...'
                : 'Backup Semua Foto Bawaan ke Drive'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label
            className={`h-10 px-4 rounded-xl bg-white text-slate-950 hover:bg-slate-100 font-semibold text-xs inline-flex items-center gap-2 transition-colors ${
              !hasDriveAccess || imageUploading
                ? 'opacity-50 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>
              {imageUploading
                ? 'Mengunggah Foto...'
                : 'Upload Foto ke Google Drive'}
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onUploadImage}
              disabled={!hasDriveAccess || imageUploading}
              className="hidden"
            />
          </label>

          <label
            className={`h-10 px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white font-semibold text-xs inline-flex items-center gap-2 transition-colors ${
              !hasDriveAccess || videoUploading
                ? 'opacity-50 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <Film className="w-4 h-4" />
            <span>
              {videoUploading
                ? `Mengunggah Video... ${videoProgress}%`
                : 'Upload Video (MP4/WebM) ke Drive'}
            </span>
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,video/x-m4v,.mp4,.webm,.mov,.m4v"
              onChange={onUploadVideo}
              disabled={!hasDriveAccess || videoUploading}
              className="hidden"
            />
          </label>
        </div>

        {videoUploading && (
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-sky-400 transition-all duration-150"
              style={{ width: `${videoProgress}%` }}
            />
          </div>
        )}
      </div>

      {!hasDriveAccess ? (
        <div className="p-8 rounded-2xl bg-white/[0.03] border border-white/10 text-center text-xs text-slate-400">
          Klik tombol <span className="text-white font-semibold">Sign in with Google</span> di banner atas untuk mengakses dan menyimpan media hotel ke Google Drive Anda.
        </div>
      ) : loadingAssets && assets.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white/[0.03] border border-white/10 text-center text-xs text-slate-400">
          Memuat daftar foto dan video dari Google Drive...
        </div>
      ) : assets.length === 0 ? (
        <div className="p-8 rounded-2xl bg-white/[0.03] border border-white/10 text-center text-xs text-slate-400">
          Belum ada foto atau video tersimpan di folder Google Drive aplikasi ini. Unggah media baru atau klik tombol backup di atas.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {assets.map((asset) => (
            <div
              key={asset.id}
              className="rounded-2xl bg-slate-900/80 border border-white/10 overflow-hidden flex flex-col"
            >
              <div className="relative h-36 bg-slate-950">
                {asset.kind === 'video' ? (
                  <ResolvedVideo
                    src={asset.downloadUrl}
                    muted
                    playsInline
                    controls
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <ResolvedImg
                    src={asset.downloadUrl}
                    alt={asset.name}
                    className="w-full h-full object-cover"
                  />
                )}
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold uppercase tracking-wider text-white">
                  {asset.kind === 'video' ? 'Video' : 'Foto'} ·{' '}
                  {formatSize(asset.sizeBytes)}
                </span>
              </div>

              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-semibold text-white truncate">
                    {asset.name}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate mt-0.5">
                    Kategori: {asset.category}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {asset.kind === 'video' ? (
                    <button
                      type="button"
                      onClick={() => onApplyAsset(asset, 'bgVideo')}
                      className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      Pakai sbg Video Latar
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => onApplyAsset(asset, 'bgImage')}
                        className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Pakai sbg Latar
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyAsset(asset, 'avatar')}
                        className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Profil
                      </button>
                      <button
                        type="button"
                        onClick={() => onApplyAsset(asset, 'brandLogo')}
                        className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                      >
                        Logo Judul
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopyUrl(asset)}
                    title="Salin URL Media"
                    className="px-2.5 py-1.5 rounded-lg bg-white/8 hover:bg-white/15 text-[11px] text-slate-200 flex items-center gap-1 cursor-pointer ml-auto"
                  >
                    {copiedId === asset.id ? (
                      <Check className="w-3 h-3 text-emerald-300" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    {copiedId === asset.id ? 'Tersalin' : 'URL'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setPendingDelete(asset)}
                    aria-label={`Hapus ${asset.name}`}
                    className="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Explicit Confirmation Modal for Deleting Google Drive Media */}
      {pendingDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          onClick={() => !deleting && setPendingDelete(null)}
        >
          <div
            className="w-full max-w-sm bg-slate-900 border border-white/15 rounded-2xl p-5 text-white shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-400/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-300" />
              </div>
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-white">
                  Hapus Media dari Google Drive?
                </h4>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  File{' '}
                  <span className="font-semibold text-white break-all">
                    {pendingDelete.name}
                  </span>{' '}
                  ({pendingDelete.kind === 'video' ? 'Video' : 'Foto'}) akan dihapus permanen dari folder Google Drive Anda.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setPendingDelete(null)}
                className="h-9 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 cursor-pointer disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="h-9 px-4 rounded-xl bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deleting ? 'Menghapus...' : 'Hapus dari Google Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
