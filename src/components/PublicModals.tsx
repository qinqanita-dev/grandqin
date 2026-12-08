import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Globe,
  Heart,
  Mail,
  MapPin,
  Phone,
  Share2,
  X,
} from 'lucide-react';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';
import type { HotelLinkItem, HotelProfile } from '../types';
import { getSafeHref, resolveActionHref } from '../utils/url';

interface HotelInfoModalProps {
  profile: HotelProfile;
  onClose: () => void;
}

export function HotelInfoModal({ profile, onClose }: HotelInfoModalProps) {
  const fullBrandName = `${profile.brandPrimary} ${profile.brandSecondary}`.trim();
  const safePublicDomain = profile.publicDomain
    ? getSafeHref(profile.publicDomain)
    : '#';
  const hasContactDetails = Boolean(
    profile.hotelAddress ||
      profile.hotelPhone ||
      profile.hotelEmail ||
      (profile.publicDomain && safePublicDomain !== '#')
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-slate-900/95 border border-white/15 rounded-t-3xl sm:rounded-3xl p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold tracking-wide">{fullBrandName}</h2>
            {profile.subtitle && (
              <p className="text-xs tracking-[0.18em] text-slate-300 uppercase mt-0.5">
                {profile.subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup info hotel"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {profile.tagline && (
          <p className="text-sm text-slate-200 mt-4 leading-relaxed">
            {profile.tagline}
          </p>
        )}

        {hasContactDetails && (
          <div className="mt-5 space-y-3 border-t border-white/10 pt-4 text-sm">
            {profile.publicDomain && safePublicDomain !== '#' && (
              <a
                href={safePublicDomain}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 text-slate-200 hover:text-white transition-colors break-all"
              >
                <Globe className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{profile.publicDomain}</span>
              </a>
            )}
            {profile.hotelAddress && (
              <div className="flex items-start gap-3 text-slate-200">
                <MapPin className="w-4 h-4 text-sky-300 shrink-0 mt-0.5" />
                <span>{profile.hotelAddress}</span>
              </div>
            )}
            {profile.hotelPhone && (
              <a
                href={getSafeHref(`tel:${profile.hotelPhone.replace(/\s+/g, '')}`)}
                className="flex items-center gap-3 text-slate-200 hover:text-white transition-colors"
              >
                <Phone className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{profile.hotelPhone}</span>
              </a>
            )}
            {profile.hotelEmail && (
              <a
                href={getSafeHref(`mailto:${profile.hotelEmail}`)}
                className="flex items-center gap-3 text-slate-200 hover:text-white transition-colors"
              >
                <Mail className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{profile.hotelEmail}</span>
              </a>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

interface SubscribeModalProps {
  brandName: string;
  onClose: () => void;
}

export function SubscribeModal({ brandName, onClose }: SubscribeModalProps) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setStatus('loading');
    setMessage('');
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        alreadySubscribed?: boolean;
      };
      if (!res.ok) {
        setStatus('error');
        setMessage(data.error || 'Gagal berlangganan.');
        return;
      }
      setStatus('success');
      setMessage(
        data.alreadySubscribed
          ? 'Email Anda sudah terdaftar untuk info promo terbaru.'
          : 'Terima kasih! Promo dan penawaran hotel akan dikirim ke email Anda.'
      );
      setEmail('');
    } catch {
      setStatus('error');
      setMessage('Terjadi kesalahan jaringan.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-slate-900/95 border border-white/15 rounded-t-3xl sm:rounded-3xl p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">Subscribe {brandName}</h2>
            <p className="text-sm text-slate-300 mt-1">
              Dapatkan info promo kamar, kuliner, dan penawaran spesial langsung di inbox Anda.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal langganan"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nama@email.com"
            className="w-full h-12 rounded-xl bg-white/10 border border-white/20 px-4 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
          {message && (
            <p
              className={`text-xs ${
                status === 'error' ? 'text-rose-300' : 'text-emerald-300'
              }`}
            >
              {message}
            </p>
          )}
          <button
            type="submit"
            disabled={status === 'loading'}
            className="w-full h-11 rounded-xl bg-white text-slate-950 font-semibold text-sm hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {status === 'loading' ? 'Menyimpan...' : 'Langganan Promo'}
          </button>
        </form>
      </div>
    </div>
  );
}

interface ShareModalProps {
  title: string;
  shareUrl?: string;
  onClose: () => void;
}

export function ShareModal({ title, shareUrl, onClose }: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const currentUrl =
    (shareUrl && shareUrl.trim()) ||
    (typeof window !== 'undefined' ? window.location.href : '');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  async function handleNativeShare() {
    if (navigator.share) {
      try {
        await navigator.share({ title, url: currentUrl });
      } catch {
        // User cancelled share sheet
      }
    } else {
      await handleCopy();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-slate-900/95 border border-white/15 rounded-t-3xl sm:rounded-3xl p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">Bagikan Halaman Hotel</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal bagikan"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 p-3 rounded-xl bg-white/10 border border-white/15">
          <span className="text-xs text-slate-200 truncate flex-1">{currentUrl}</span>
          <button
            type="button"
            onClick={handleCopy}
            className="px-3 py-1.5 rounded-lg bg-white text-slate-950 text-xs font-semibold flex items-center gap-1.5 shrink-0 hover:bg-slate-100 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Tersalin' : 'Salin'}
          </button>
        </div>

        {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={handleNativeShare}
            className="mt-3 w-full h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Share2 className="w-4 h-4" />
            Bagikan lewat Aplikasi Lain
          </button>
        )}
      </div>
    </div>
  );
}

interface PackageChoiceModalProps {
  link: HotelLinkItem;
  onClose: () => void;
}

export function PackageChoiceModal({ link, onClose }: PackageChoiceModalProps) {
  const packages = link.subLinks ?? [];
  const resolvedThumbUrl = useResolvedMediaUrl(link.thumbnailUrl);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-slate-900/95 border border-white/15 rounded-t-3xl sm:rounded-3xl p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {resolvedThumbUrl ? (
              <img
                src={resolvedThumbUrl}
                alt={link.title}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-full object-cover border border-white/20 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
            )}
            <div>
              <h2 className="text-base font-bold leading-snug">{link.title}</h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Pilih paket yang ingin Anda lihat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pilihan paket"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {link.description && (
          <p className="text-sm text-slate-300 mt-3 leading-relaxed">
            {link.description}
          </p>
        )}

        <div className="mt-5 space-y-2.5">
          {packages.map((pkg) => {
            const safeUrl = resolveActionHref(pkg.url, {
              isWhatsApp: pkg.title.toLowerCase().includes('whatsapp'),
            });
            if (safeUrl === '#' || safeUrl.startsWith('#')) return null;

            return (
              <a
                key={pkg.id}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onClose}
                className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-white/12 hover:bg-white/20 border border-white/15 flex items-center justify-between gap-3 text-sm font-semibold text-white transition-colors"
              >
                <span>{pkg.title}</span>
                <ExternalLink className="w-4 h-4 text-slate-300 shrink-0" aria-hidden="true" />
              </a>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface LinkDetailModalProps {
  link: HotelLinkItem;
  onClose: () => void;
  onNavigateExternal: (link: HotelLinkItem) => void;
}

export function LinkDetailModal({
  link,
  onClose,
  onNavigateExternal,
}: LinkDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const resolvedThumbUrl = useResolvedMediaUrl(link.thumbnailUrl);
  const subLinks = link.subLinks ?? [];
  const hasPackages = subLinks.length > 0;
  const safeHref = resolveActionHref(link.url, {
    isWhatsApp:
      link.id === 'link-contact-whatsapp' ||
      link.title.toLowerCase().includes('whatsapp'),
  });
  const isExternal =
    !hasPackages &&
    (safeHref.startsWith('http://') ||
      safeHref.startsWith('https://') ||
      safeHref.startsWith('mailto:') ||
      safeHref.startsWith('tel:'));

  async function handleCopy() {
    try {
      const urlToCopy = isExternal ? safeHref : window.location.href;
      await navigator.clipboard.writeText(urlToCopy);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-slate-900/95 border border-white/15 rounded-t-3xl sm:rounded-3xl p-6 text-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-white/25 rounded-full mx-auto mb-4 sm:hidden" />
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            {resolvedThumbUrl && (
              <img
                src={resolvedThumbUrl}
                alt={link.title}
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-full object-cover border border-white/20 shrink-0"
              />
            )}
            <div>
              <h2 className="text-base font-bold leading-snug">{link.title}</h2>
              {isExternal && (
                <p className="text-xs text-slate-400 truncate max-w-[230px] mt-0.5">
                  {safeHref}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail menu"
            className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {link.description && (
          <p className="text-sm text-slate-200 mt-4 leading-relaxed">
            {link.description}
          </p>
        )}

        {hasPackages ? (
          <div className="mt-5 space-y-2.5">
            {subLinks.map((pkg) => {
              const pkgHref = resolveActionHref(pkg.url, {
                isWhatsApp: pkg.title.toLowerCase().includes('whatsapp'),
              });
              if (pkgHref === '#' || pkgHref.startsWith('#')) return null;
              return (
                <a
                  key={pkg.id}
                  href={pkgHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onClose}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 flex items-center justify-between gap-3 text-sm font-semibold text-white transition-colors"
                >
                  <span>{pkg.title}</span>
                  <ExternalLink className="w-4 h-4 text-slate-300 shrink-0" />
                </a>
              );
            })}
          </div>
        ) : (
          <div className="mt-5 flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCopy}
              className="flex-1 h-11 rounded-xl bg-white/12 hover:bg-white/20 text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Link Tersalin' : 'Salin Link'}
            </button>

            {isExternal && (
              <button
                type="button"
                onClick={() => {
                  onNavigateExternal(link);
                  onClose();
                }}
                className="flex-1 h-11 rounded-xl bg-white text-slate-950 hover:bg-slate-100 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>Buka Tautan</span>
                <ExternalLink className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
