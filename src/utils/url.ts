export const WHATSAPP_BOOKING_TEMPLATE =
  'Assalamualaikum admin, saya dari sosmed Instagram / Tiktok Grand Qin Hotel Banjarbaru, mau pesan kamar, apakah ada promo?';

export function isSafeHref(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('#') || trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol);
  } catch {
    return false;
  }
}

export function getSafeHref(rawUrl: string): string {
  return isSafeHref(rawUrl) ? rawUrl.trim() : '#';
}

export function resolveActionHref(
  rawUrl: string,
  options?: { isWhatsApp?: boolean }
): string {
  const safeUrl = getSafeHref(rawUrl);
  if (safeUrl === '#' || safeUrl.startsWith('#') || safeUrl.startsWith('/')) {
    return safeUrl;
  }

  if (options?.isWhatsApp && safeUrl.startsWith('tel:')) {
    const digits = safeUrl.slice(4).replace(/\D+/g, '');
    if (digits) {
      return `https://wa.me/${digits}?text=${encodeURIComponent(WHATSAPP_BOOKING_TEMPLATE)}`;
    }
  }

  try {
    let parsed = new URL(safeUrl);
    const host = parsed.hostname.toLowerCase();

    if (
      host === 'bit.ly' &&
      parsed.pathname.replace(/\/+$/, '').toLowerCase() === '/reservasisosmedgrandqin'
    ) {
      parsed = new URL('https://wa.me/628115120099');
    }

    const effectiveHost = parsed.hostname.toLowerCase();
    const isWaMe = effectiveHost === 'wa.me' || effectiveHost === 'www.wa.me';
    const isWaApi =
      (effectiveHost === 'api.whatsapp.com' ||
        effectiveHost === 'web.whatsapp.com') &&
      parsed.pathname.toLowerCase().startsWith('/send');

    if (isWaMe || isWaApi) {
      if (!parsed.searchParams.get('text')?.trim()) {
        const params = new URLSearchParams(parsed.search);
        params.set('text', WHATSAPP_BOOKING_TEMPLATE);
        const query = params.toString().replace(/\+/g, '%20');
        return `${parsed.origin}${parsed.pathname}?${query}${parsed.hash}`;
      }
      return parsed.toString();
    }
  } catch {
    return safeUrl;
  }

  return safeUrl;
}
