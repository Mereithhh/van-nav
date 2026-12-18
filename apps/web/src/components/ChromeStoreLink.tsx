import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { cn } from '@van-nav/ui';

export function ChromeStoreLink({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <a
      href="https://chromewebstore.google.com/detail/miaeloiglifaghkgfnhhldljgdfoeffn"
      target="_blank"
      rel="noopener noreferrer"
      title="在 Chrome 应用商店安装 Van Nav 官方收藏同步扩展"
      className={cn('vn-focus-ring inline-flex items-center gap-1.5 font-medium', className)}
    >
      {children}
      <ExternalLink aria-hidden="true" className="size-3.5 shrink-0" />
    </a>
  );
}
