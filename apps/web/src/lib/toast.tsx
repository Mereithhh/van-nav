import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { cn } from '@van-nav/ui';

type ToastTone = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastContextValue {
  notify: (message: string, tone?: ToastTone) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const remove = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'info') => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setItems((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => remove(id), 3200);
    },
    [remove],
  );

  const value = useMemo<ToastContextValue>(() => ({
    notify,
    success: (m) => notify(m, 'success'),
    error: (m) => notify(m, 'error'),
    info: (m) => notify(m, 'info'),
  }), [notify]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      >
        {items.map((item) => (
          <div
            key={item.id}
            role="status"
            className={cn(
              'pointer-events-auto flex items-center gap-2.5 px-3.5 py-2.5 text-sm rounded-[var(--vn-radius-md)] border shadow-[var(--vn-shadow-md)]',
              'bg-[var(--vn-surface-elevated)] text-[var(--vn-fg)] border-[var(--vn-border)]',
            )}
          >
            {item.tone === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--vn-success)]" />}
            {item.tone === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-[var(--vn-danger)]" />}
            {item.tone === 'info' && <Info className="h-4 w-4 shrink-0 text-[var(--vn-accent)]" />}
            <span className="min-w-0 flex-1 break-words leading-snug">{item.message}</span>
            <button
              type="button"
              onClick={() => remove(item.id)}
              className="p-0.5 text-[var(--vn-fg-subtle)] hover:text-[var(--vn-fg)] cursor-pointer"
              aria-label="关闭通知"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
