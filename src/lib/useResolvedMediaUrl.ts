import { useEffect, useState } from 'react';
import { getCachedResolvedMediaUrl, resolveMediaUrl } from './firebaseMedia';

export function useResolvedMediaUrl(rawUrl?: string | null): string {
  const input = (rawUrl || '').trim();
  const [resolved, setResolved] = useState<string>(() => {
    if (!input) return '';
    return getCachedResolvedMediaUrl(input) || (input.startsWith('/media-db/') ? '' : input);
  });

  useEffect(() => {
    if (!input) {
      setResolved('');
      return;
    }
    if (!input.startsWith('/media-db/')) {
      setResolved(input);
      return;
    }

    const cached = getCachedResolvedMediaUrl(input);
    if (cached) {
      setResolved(cached);
      return;
    }

    let cancelled = false;
    setResolved('');
    void resolveMediaUrl(input).then((url) => {
      if (!cancelled) {
        setResolved(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [input]);

  return resolved;
}
