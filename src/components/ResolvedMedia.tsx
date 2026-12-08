import type { ImgHTMLAttributes, VideoHTMLAttributes } from 'react';
import { useResolvedMediaUrl } from '../lib/useResolvedMediaUrl';

export function ResolvedImg({
  src,
  alt = '',
  ...rest
}: ImgHTMLAttributes<HTMLImageElement>) {
  const resolved = useResolvedMediaUrl(src);
  if (!resolved) return null;
  return <img src={resolved} alt={alt} referrerPolicy="no-referrer" {...rest} />;
}

export function ResolvedVideo({
  src,
  poster,
  ...rest
}: VideoHTMLAttributes<HTMLVideoElement>) {
  const resolvedSrc = useResolvedMediaUrl(src);
  const resolvedPoster = useResolvedMediaUrl(poster);
  if (!resolvedSrc) return null;
  return (
    <video
      src={resolvedSrc}
      poster={resolvedPoster || undefined}
      {...rest}
    />
  );
}
