// A destination's photo (looked up from Wikipedia in the browser; see lib/photos.ts).
// Fades in once loaded; shows a placeholder tile if there's no photo or it can't be loaded.
import { useState } from 'react';
import { useDestinationPhoto } from '@/lib/photos';
import { cn } from '@/lib/utils';

interface Props {
  city: string;
  className?: string;
  /** Classes for the <img> itself (e.g. a hover zoom); the wrapper keeps the size and clipping. */
  imgClassName?: string;
}

export default function DestinationPhoto({ city, className, imgClassName }: Props) {
  const photo = useDestinationPhoto(city);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);
  const url = photo?.url;

  if (photo === null || (url && failedUrl === url)) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'flex items-center justify-center bg-linear-to-br from-slate-800 to-indigo-950 text-3xl font-semibold text-muted-foreground',
          className,
        )}
      >
        {city.charAt(0)}
      </div>
    );
  }
  return (
    // The muted background shows while the photo is looked up and loads, then it fades in over it.
    <div className={cn('overflow-hidden bg-muted', className)}>
      {url && (
        <img
          src={url}
          alt={city}
          loading="lazy"
          // A cached photo can finish loading before React attaches onLoad; check `complete` too.
          ref={(img) => {
            if (img?.complete && img.naturalWidth > 0 && loadedUrl !== url) setLoadedUrl(url);
          }}
          onLoad={() => setLoadedUrl(url)}
          onError={() => setFailedUrl(url)}
          className={cn(
            'size-full object-cover opacity-0 transition-[opacity,scale] duration-500 ease-out',
            loadedUrl === url && 'opacity-100',
            imgClassName,
          )}
        />
      )}
    </div>
  );
}
