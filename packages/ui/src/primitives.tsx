import * as React from 'react';
import * as SwitchPrimitive from '@radix-ui/react-switch';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from './cn.ts';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full h-9 px-3 text-sm bg-[var(--vn-surface)] text-[var(--vn-fg)] placeholder:text-[var(--vn-fg-subtle)]',
      'border border-[var(--vn-border)] rounded-[var(--vn-radius-sm)] transition-colors vn-focus-ring',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full min-h-[84px] p-3 text-sm bg-[var(--vn-surface)] text-[var(--vn-fg)] placeholder:text-[var(--vn-fg-subtle)]',
      'border border-[var(--vn-border)] rounded-[var(--vn-radius-sm)] transition-colors vn-focus-ring',
      className,
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full h-9 px-3 text-sm bg-[var(--vn-surface)] text-[var(--vn-fg)]',
      'border border-[var(--vn-border)] rounded-[var(--vn-radius-sm)] transition-colors vn-focus-ring',
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = 'Select';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
}

export function Switch({ checked, onCheckedChange, disabled, id, 'aria-label': ariaLabel }: SwitchProps) {
  return (
    <SwitchPrimitive.Root
      id={id}
      aria-label={ariaLabel}
      checked={checked}
      onCheckedChange={onCheckedChange}
      disabled={disabled}
      className={cn(
        'peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-transparent transition-colors vn-focus-ring disabled:opacity-50',
        checked ? 'bg-[var(--vn-accent)]' : 'bg-[var(--vn-border-strong)]',
      )}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          'pointer-events-none block h-4 w-4 rounded-full bg-[var(--vn-fg-inverse)] shadow-[var(--vn-shadow-sm)] transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0.5',
        )}
      />
    </SwitchPrimitive.Root>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-[var(--vn-bg-subtle)] text-[var(--vn-fg-muted)] border-[var(--vn-border)]',
  accent: 'bg-[var(--vn-accent-soft)] text-[var(--vn-accent)] border-transparent',
  success: 'bg-[var(--vn-success-soft)] text-[var(--vn-success)] border-transparent',
  warning: 'bg-[var(--vn-warning-soft)] text-[var(--vn-warning)] border-transparent',
  danger: 'bg-[var(--vn-danger-soft)] text-[var(--vn-danger)] border-transparent',
};

export function Badge({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium border rounded-[var(--vn-radius-pill)]',
        badgeTones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
}

const modalSizes = {
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-5xl',
};

export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  size = 'md',
}: ModalProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--vn-bg)]/70 backdrop-blur-sm animate-in fade-in duration-150" />
        <DialogPrimitive.Content
          className={cn(
            'fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2',
            'bg-[var(--vn-surface-elevated)] text-[var(--vn-fg)] border border-[var(--vn-border)]',
            'rounded-[var(--vn-radius-lg)] shadow-[var(--vn-shadow-lg)] max-h-[88vh] flex flex-col overflow-hidden',
            modalSizes[size],
          )}
        >
          <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[var(--vn-border)]">
            <div>
              <DialogPrimitive.Title className="text-base font-semibold text-[var(--vn-fg)]">
                {title}
              </DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description className="text-xs text-[var(--vn-fg-muted)] mt-1">
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              aria-label="Close"
              className="p-1.5 rounded-[var(--vn-radius-sm)] text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </DialogPrimitive.Close>
          </div>
          <div className="p-5 overflow-y-auto flex-1">{children}</div>
          {footer && (
            <div className="px-5 py-3.5 border-t border-[var(--vn-border)] bg-[var(--vn-bg-subtle)]/50 flex items-center justify-end gap-2">
              {footer}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block space-y-1.5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--vn-fg)]">{label}</span>
        {hint && <span className="text-[11px] text-[var(--vn-fg-subtle)]">{hint}</span>}
      </div>
      {children}
    </label>
  );
}
