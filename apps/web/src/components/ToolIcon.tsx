import { useEffect, useState } from 'react';
import type { IconMode } from '@van-nav/contracts';
import { pickAvatarColor, pickAvatarInitial } from '../lib/avatarPalette.ts';

function resolveIconSrc(
  logo: string,
  url: string,
  iconMode: IconMode,
  faviconFallback: string,
): string | null {
  if (iconMode === 'none') return null;

  const trimmed = (logo || '').trim();
  if (trimmed.startsWith('data:')) return trimmed;

  if (trimmed) {
    if (iconMode === 'direct') {
      return trimmed;
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return `/api/img?url=${encodeURIComponent(trimmed)}`;
    }
    return trimmed;
  }

  if (faviconFallback && faviconFallback.includes('{host}')) {
    try {
      const host = new URL(url).host;
      if (host) {
        return faviconFallback.replaceAll('{host}', encodeURIComponent(host));
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function ToolIcon({
  name,
  logo,
  url,
  iconMode,
  faviconFallback,
  compact,
}: {
  name: string;
  logo: string;
  url: string;
  iconMode: IconMode;
  faviconFallback: string;
  compact?: boolean;
}) {
  const src = resolveIconSrc(logo, url, iconMode, faviconFallback);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (iconMode === 'none') {
    return null;
  }

  const sizeClass = compact ? 'h-8 w-8 text-xs' : 'h-10 w-10 text-sm';

  if (!src || failed) {
    return (
      <div
        aria-hidden="true"
        className={`${sizeClass} shrink-0 rounded-[var(--vn-radius-sm)] flex items-center justify-center font-semibold text-[var(--vn-fg-inverse)] select-none`}
        style={{ backgroundColor: pickAvatarColor(name || url) }}
      >
        {pickAvatarInitial(name || url)}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} shrink-0 rounded-[var(--vn-radius-sm)] bg-[var(--vn-bg-subtle)] border border-[var(--vn-border)] flex items-center justify-center overflow-hidden p-1`}
    >
      <img
        src={src}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-contain"
        onError={() => setFailed(true)}
      />
    </div>
  );
}
