import React, { useEffect, useState } from 'react';
import { getMemorySessionToken } from '../lib/api';

export function AuthImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [objectUrl, setObjectUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!src) {
      setObjectUrl('');
      setFailed(false);
      return;
    }
    if (!src.startsWith('/api/')) {
      setObjectUrl(src);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let localUrl = '';
    const token = getMemorySessionToken();
    fetch(src, {
      credentials: 'include',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then((res) => {
        if (!res.ok) throw new Error('Image load failed');
        return res.blob();
      })
      .then((blob) => {
        if (cancelled) return;
        localUrl = URL.createObjectURL(blob);
        setObjectUrl(localUrl);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (localUrl) URL.revokeObjectURL(localUrl);
    };
  }, [src]);

  if (failed || !objectUrl) {
    return (
      <div
        className={`flex items-center justify-center bg-zinc-100 dark:bg-zinc-950 text-[10px] text-zinc-500 ${className}`}
      >
        {failed ? 'Unavailable' : 'Loading...'}
      </div>
    );
  }

  return <img src={objectUrl} alt={alt} className={className} />;
}
