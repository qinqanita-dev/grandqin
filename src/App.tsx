import { useCallback, useEffect, useRef, useState } from 'react';
import { Info, Settings, Share, Volume2, VolumeX } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AdminPasscodeModal } from './components/AdminPasscodeModal';
import { LinkButtonRow } from './components/LinkButtonRow';
import {
  HotelInfoModal,
  LinkDetailModal,
  PackageChoiceModal,
  ShareModal,
} from './components/PublicModals';
import { SocialLogoBar } from './components/SocialLogoBar';
import { loadPublicHubFromFirestore } from './lib/firebaseMedia';
import { useResolvedMediaUrl } from './lib/useResolvedMediaUrl';
import type { HotelLinkItem, PublicHubData, SocialLogoItem } from './types';
import { resolveActionHref } from './utils/url';

export default function App() {
  const [hubData, setHubData] = useState<PublicHubData | null>(null);
  const [loading, setLoading] = useState(true);
  const [avatarError, setAvatarError] = useState(false);
  const [brandLogoError, setBrandLogoError] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  // Public modal states
  const [showHotelInfo, setShowHotelInfo] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [selectedLinkDetail, setSelectedLinkDetail] =
    useState<HotelLinkItem | null>(null);
  const [selectedPackageLink, setSelectedPackageLink] =
    useState<HotelLinkItem | null>(null);

  // Admin auth & modal state (token kept strictly in React memory)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [showPasscodeModal, setShowPasscodeModal] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);

  const viewTrackedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const autoUnmutePendingRef = useRef(false);

  const loadPublicData = useCallback(async () => {
    try {
      const [apiResult, firestoreResult] = await Promise.allSettled([
        fetch('/api/public', { cache: 'no-store' }).then((res) =>
          res.ok ? (res.json() as Promise<PublicHubData>) : null
        ),
        loadPublicHubFromFirestore(),
      ]);

      const apiData =
        apiResult.status === 'fulfilled' ? apiResult.value : null;
      const firestoreData =
        firestoreResult.status === 'fulfilled' ? firestoreResult.value : null;

      const resolved = firestoreData ?? apiData;
      if (resolved) {
        setHubData(resolved);
        setAvatarError(false);
        setBrandLogoError(false);
        setVideoError(false);
      }
    } catch {
      // Keep existing state on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicData();
    if (!viewTrackedRef.current) {
      viewTrackedRef.current = true;
      void fetch('/api/analytics/view', { method: 'POST', keepalive: true }).catch(
        () => {}
      );
    }
  }, [loadPublicData]);

  const attemptPlayVideo = useCallback(async (preferMuted: boolean) => {
    const el = videoRef.current;
    if (!el) return;
    el.playsInline = true;
    el.volume = 1;
    el.muted = preferMuted;
    el.defaultMuted = preferMuted;
    try {
      await el.play();
      if (!preferMuted) {
        autoUnmutePendingRef.current = false;
      }
    } catch {
      if (!preferMuted) {
        // Browser blocked unmuted autoplay until user interacts; start muted and unmute on first tap
        autoUnmutePendingRef.current = true;
        el.muted = true;
        el.defaultMuted = true;
        setIsMuted(true);
        el.play().catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    if (hubData?.background.mode !== 'video' || !hubData.background.videoUrl) {
      return;
    }
    void attemptPlayVideo(isMuted);
  }, [hubData?.background.mode, hubData?.background.videoUrl, isMuted, attemptPlayVideo]);

  useEffect(() => {
    function handleFirstInteraction() {
      if (!autoUnmutePendingRef.current) return;
      const el = videoRef.current;
      if (!el) return;
      autoUnmutePendingRef.current = false;
      el.muted = false;
      el.defaultMuted = false;
      el.volume = 1;
      setIsMuted(false);
      el.play().catch(() => {});
    }

    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, []);

  function trackLinkClick(linkId: string) {
    void fetch(`/api/links/${encodeURIComponent(linkId)}/click`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});
  }

  function handleOpenLink(link: HotelLinkItem) {
    trackLinkClick(link.id);
    if (Array.isArray(link.subLinks) && link.subLinks.length > 0) {
      setSelectedPackageLink(link);
      return;
    }
    const isWhatsApp =
      link.id === 'link-contact-whatsapp' ||
      link.title.toLowerCase().includes('whatsapp');
    const safeUrl = resolveActionHref(link.url, { isWhatsApp });
    if (safeUrl === '#' || safeUrl.startsWith('#')) {
      setSelectedLinkDetail(link);
      return;
    }
    if (safeUrl.startsWith('mailto:') || safeUrl.startsWith('tel:')) {
      window.location.href = safeUrl;
      return;
    }
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }

  function handleOpenSocialLogo(item: SocialLogoItem) {
    void fetch(`/api/social/${encodeURIComponent(item.id)}/click`, {
      method: 'POST',
      keepalive: true,
    }).catch(() => {});

    const isWhatsApp =
      item.presetIcon === 'whatsapp' ||
      item.label.toLowerCase().includes('whatsapp');
    const safeUrl = resolveActionHref(item.url, { isWhatsApp });
    if (safeUrl === '#' || safeUrl.startsWith('#')) return;
    if (safeUrl.startsWith('mailto:') || safeUrl.startsWith('tel:')) {
      window.location.href = safeUrl;
      return;
    }
    window.open(safeUrl, '_blank', 'noopener,noreferrer');
  }

  function handleGearClick() {
    if (adminToken) {
      setShowAdminPanel(true);
    } else {
      setShowPasscodeModal(true);
    }
  }

  const resolvedBgImageUrl = useResolvedMediaUrl(hubData?.background.imageUrl);
  const resolvedBgVideoUrl = useResolvedMediaUrl(hubData?.background.videoUrl);
  const resolvedAvatarUrl = useResolvedMediaUrl(hubData?.profile.avatarUrl);
  const resolvedBrandLogoUrl = useResolvedMediaUrl(hubData?.profile.brandLogoUrl);

  if (loading || !hubData) {
    return (
      <div className="min-h-screen w-full bg-[#0b1118] flex items-center justify-center text-white/70 text-sm">
        Memuat halaman hotel...
      </div>
    );
  }

  const { profile, background, sections, links, socialLinks = [] } = hubData;
  const fullBrandName = `${profile.brandPrimary} ${profile.brandSecondary}`.trim();

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden text-white">
      {/* Full-bleed Atmospheric Image or Video Background */}
      <div className="fixed inset-0 z-0 overflow-hidden bg-slate-950 pointer-events-none">
        {background.mode === 'video' && resolvedBgVideoUrl && !videoError ? (
          <video
            ref={videoRef}
            key={resolvedBgVideoUrl}
            src={resolvedBgVideoUrl}
            poster={resolvedBgImageUrl || undefined}
            autoPlay
            loop
            muted={isMuted}
            playsInline
            preload="auto"
            onCanPlay={() => {
              const el = videoRef.current;
              if (el && el.paused) {
                void attemptPlayVideo(isMuted);
              }
            }}
            onError={() => setVideoError(true)}
            style={
              background.blurAmount > 0
                ? { filter: `blur(${background.blurAmount}px)` }
                : undefined
            }
            className="w-full h-full object-cover scale-105"
          />
        ) : resolvedBgImageUrl ? (
          <img
            key={resolvedBgImageUrl}
            src={resolvedBgImageUrl}
            alt={fullBrandName}
            referrerPolicy="no-referrer"
            style={
              background.blurAmount > 0
                ? { filter: `blur(${background.blurAmount}px)` }
                : undefined
            }
            className="w-full h-full object-cover scale-105"
          />
        ) : null}

        {/* Measured Contrast Scrim */}
        <div
          className="absolute inset-0 transition-opacity duration-300"
          style={{
            backgroundColor: `rgba(8, 13, 20, ${background.overlayOpacity / 100})`,
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/25 via-transparent to-black/50 pointer-events-none" />
      </div>

      {/* Top Action Bar */}
      <header className="relative z-10 w-full max-w-3xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 flex items-center justify-between">
        {/* Left: Hotel Info Emblem & Sound Toggle */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHotelInfo(true)}
            aria-label="Informasi Hotel"
            title="Informasi Hotel"
            className="w-11 h-11 rounded-full backdrop-blur-xl bg-white/18 hover:bg-white/28 border border-white/25 flex items-center justify-center text-white shadow-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Info className="w-5 h-5" aria-hidden="true" />
          </button>

          {background.mode === 'video' && background.videoUrl && !videoError && (
            <button
              type="button"
              onClick={() => {
                autoUnmutePendingRef.current = false;
                const nextMuted = !isMuted;
                setIsMuted(nextMuted);
                const el = videoRef.current;
                if (el) {
                  el.muted = nextMuted;
                  el.defaultMuted = nextMuted;
                  if (!nextMuted) {
                    el.volume = 1;
                    el.play().catch(() => {});
                  }
                }
              }}
              aria-label={isMuted ? 'Nyalakan Suara Video' : 'Bisukan Suara Video'}
              title={isMuted ? 'Nyalakan Suara Video' : 'Bisukan Suara Video'}
              className="w-11 h-11 rounded-full backdrop-blur-xl bg-white/18 hover:bg-white/28 border border-white/25 flex items-center justify-center text-white shadow-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Right: Share and Admin Gear Button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowShare(true)}
            aria-label="Bagikan halaman"
            title="Bagikan halaman"
            className="w-11 h-11 rounded-full backdrop-blur-xl bg-white/18 hover:bg-white/28 border border-white/25 flex items-center justify-center text-white shadow-lg transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Share className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleGearClick}
            aria-label="Menu Admin"
            title="Menu Admin"
            className="w-11 h-11 rounded-full backdrop-blur-xl bg-white/18 hover:bg-white/30 border border-white/25 flex items-center justify-center text-white shadow-lg transition-all shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Centered Linktree Hub Column */}
      <main className="relative z-10 w-full max-w-[560px] mx-auto px-4 sm:px-6 pt-4 pb-16">
        {/* Profile Header */}
        <section className="flex flex-col items-center text-center">
          <div className="w-24 h-24 rounded-full overflow-hidden ring-2 ring-white/40 shadow-2xl bg-slate-800 flex items-center justify-center">
            {resolvedAvatarUrl && !avatarError ? (
              <img
                src={resolvedAvatarUrl}
                alt={fullBrandName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-xl font-bold tracking-wider text-white">
                {fullBrandName
                  .split(/\s+/)
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((w) => w[0])
                  .join('')
                  .toUpperCase()}
              </span>
            )}
          </div>

          {profile.headerMode === 'image' && resolvedBrandLogoUrl && !brandLogoError ? (
            <h1 className="mt-4 flex justify-center">
              <img
                src={resolvedBrandLogoUrl}
                alt={fullBrandName}
                referrerPolicy="no-referrer"
                onError={() => setBrandLogoError(true)}
                className="max-h-20 sm:max-h-24 w-auto max-w-[280px] sm:max-w-[340px] object-contain drop-shadow-[0_2px_12px_rgba(0,0,0,0.45)]"
              />
            </h1>
          ) : (
            <h1 className="mt-4 text-2xl sm:text-3xl leading-tight tracking-[0.04em] text-white text-balance drop-shadow-[0_2px_10px_rgba(0,0,0,0.45)]">
              <span className="font-semibold">{profile.brandPrimary}</span>
              {profile.brandSecondary && (
                <span className="font-light ml-1.5">{profile.brandSecondary}</span>
              )}
            </h1>
          )}

          {profile.subtitle && (
            <p className="mt-2 text-xs sm:text-[13px] tracking-[0.22em] text-white/95 uppercase font-medium drop-shadow-[0_1px_4px_rgba(0,0,0,0.45)]">
              {profile.subtitle}
            </p>
          )}

          {profile.tagline && (
            <p className="mt-2.5 text-sm sm:text-[15px] text-white/95 font-medium max-w-md leading-relaxed drop-shadow-[0_1px_4px_rgba(0,0,0,0.5)]">
              {profile.tagline}
            </p>
          )}

          {/* Top Circular Official Social & Contact Icons */}
          <SocialLogoBar
            items={socialLinks}
            onItemClick={handleOpenSocialLogo}
          />
        </section>

        {/* Link Sections */}
        <div className="mt-7 space-y-7">
          {sections.map((section) => {
            const sectionLinks = links.filter((l) => l.sectionId === section.id);
            if (sectionLinks.length === 0) return null;

            return (
              <section key={section.id} className="space-y-3">
                {section.title.trim() && (
                  <h2 className="text-[15px] font-bold text-white text-center tracking-wide drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
                    {section.title}
                  </h2>
                )}
                <div className="space-y-3">
                  {sectionLinks.map((link) => (
                    <LinkButtonRow
                      key={link.id}
                      link={link}
                      onOpenLink={handleOpenLink}
                      onOpenOptions={(item) => setSelectedLinkDetail(item)}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        {/* Quiet Footer */}
        <footer className="mt-8 text-center text-xs text-white/65">
          <button
            type="button"
            onClick={() => setShowHotelInfo(true)}
            className="hover:text-white transition-colors cursor-pointer"
          >
            {profile.subtitle ? `${fullBrandName} · ${profile.subtitle}` : fullBrandName}
          </button>
        </footer>
      </main>

      {/* Public Modals */}
      {showHotelInfo && (
        <HotelInfoModal
          profile={profile}
          onClose={() => setShowHotelInfo(false)}
        />
      )}

      {showShare && (
        <ShareModal
          title={fullBrandName}
          shareUrl={profile.publicDomain}
          onClose={() => setShowShare(false)}
        />
      )}

      {selectedPackageLink && (
        <PackageChoiceModal
          link={selectedPackageLink}
          onClose={() => setSelectedPackageLink(null)}
        />
      )}

      {selectedLinkDetail && (
        <LinkDetailModal
          link={selectedLinkDetail}
          onClose={() => setSelectedLinkDetail(null)}
          onNavigateExternal={handleOpenLink}
        />
      )}

      {/* Admin Modals */}
      {showPasscodeModal && (
        <AdminPasscodeModal
          onClose={() => setShowPasscodeModal(false)}
          onAuthenticated={(token) => {
            setAdminToken(token);
            setShowPasscodeModal(false);
            setShowAdminPanel(true);
          }}
        />
      )}

      {showAdminPanel && adminToken && (
        <AdminPanel
          token={adminToken}
          onClose={() => setShowAdminPanel(false)}
          onLogout={() => {
            setAdminToken(null);
            setShowAdminPanel(false);
          }}
          onPublicDataUpdated={(updated) => {
            if (updated) {
              setHubData(updated);
              setAvatarError(false);
              setBrandLogoError(false);
              setVideoError(false);
            } else {
              void loadPublicData();
            }
          }}
        />
      )}
    </div>
  );
}
