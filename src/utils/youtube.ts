export interface ParsedYouTubeSource {
  kind: 'video' | 'playlist' | 'invalid';
  videoId: string | null;
  playlistId: string | null;
  isShort: boolean;
  embedUrl: string | null;
  thumbnailUrl: string | null;
  watchUrl: string | null;
}

const VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_RE = /^[a-zA-Z0-9_-]{10,64}$/;

export function parseYouTubeUrl(
  rawUrl: string,
  options?: { autoplay?: boolean }
): ParsedYouTubeSource {
  const empty: ParsedYouTubeSource = {
    kind: 'invalid',
    videoId: null,
    playlistId: null,
    isShort: false,
    embedUrl: null,
    thumbnailUrl: null,
    watchUrl: null,
  };

  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return empty;

  let normalized = trimmed;
  if (!/^https?:\/\//i.test(normalized)) {
    normalized = `https://${normalized}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return empty;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const isYoutubeHost =
    host === 'youtube.com' ||
    host === 'youtu.be' ||
    host === 'youtube-nocookie.com';
  if (!isYoutubeHost) return empty;

  const segments = parsed.pathname.split('/').filter(Boolean);
  const rawList = parsed.searchParams.get('list')?.trim() || '';
  const playlistId = PLAYLIST_ID_RE.test(rawList) ? rawList : null;

  let candidateVideoId = '';
  let isShort = false;

  if (host === 'youtu.be') {
    candidateVideoId = segments[0] || '';
  } else if (segments[0] === 'shorts' && segments[1]) {
    candidateVideoId = segments[1];
    isShort = true;
  } else if (segments[0] === 'embed' && segments[1] && segments[1] !== 'videoseries') {
    candidateVideoId = segments[1];
  } else if (segments[0] === 'live' && segments[1]) {
    candidateVideoId = segments[1];
  } else if (segments[0] === 'watch' || parsed.searchParams.has('v')) {
    candidateVideoId = parsed.searchParams.get('v')?.trim() || '';
  }

  const videoId = VIDEO_ID_RE.test(candidateVideoId) ? candidateVideoId : null;
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
  });
  if (options?.autoplay) {
    params.set('autoplay', '1');
  }

  if (videoId) {
    if (playlistId) {
      params.set('list', playlistId);
    }
    return {
      kind: 'video',
      videoId,
      playlistId,
      isShort,
      embedUrl: `https://www.youtube.com/embed/${videoId}?${params.toString()}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
      watchUrl: isShort
        ? `https://www.youtube.com/shorts/${videoId}`
        : playlistId
          ? `https://www.youtube.com/watch?v=${videoId}&list=${playlistId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
    };
  }

  if (playlistId) {
    params.set('list', playlistId);
    return {
      kind: 'playlist',
      videoId: null,
      playlistId,
      isShort: false,
      embedUrl: `https://www.youtube.com/embed/videoseries?${params.toString()}`,
      thumbnailUrl: null,
      watchUrl: `https://www.youtube.com/playlist?list=${playlistId}`,
    };
  }

  return empty;
}
