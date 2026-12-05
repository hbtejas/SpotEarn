import { useEffect, useState } from 'react';

export function Photo({ path, alt, className }: { path?: string | null; alt: string; className?: string }) {
  const [src, setSrc] = useState<string | null>(path?.startsWith('http') ? path : null);
  useEffect(() => {
    if (!path || path.startsWith('http')) { setSrc(path || null); return; }
    let cancelled = false;
    fetch(`/api/photos?path=${encodeURIComponent(path)}`, { credentials: 'include' })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!cancelled) setSrc(data?.url || null); })
      .catch(() => { if (!cancelled) setSrc(null); });
    return () => { cancelled = true; };
  }, [path]);
  if (!src) return <div className={`bg-gradient-to-br from-secondary to-background ${className || ''}`} aria-label={alt} />;
  return <img src={src} alt={alt} loading="lazy" className={className} />;
}
