import * as React from 'react';
import { cn } from './cn.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--vn-accent)] text-[var(--vn-accent-fg)] hover:bg-[var(--vn-accent-hover)] border border-transparent shadow-[var(--vn-shadow-sm)]',
  secondary:
    'bg-[var(--vn-bg-subtle)] text-[var(--vn-fg)] hover:bg-[var(--vn-surface-hover)] border border-[var(--vn-border)]',
  outline:
    'bg-[var(--vn-surface)] text-[var(--vn-fg)] hover:bg-[var(--vn-surface-hover)] hover:border-[var(--vn-border-strong)] border border-[var(--vn-border)]',
  ghost:
    'bg-transparent text-[var(--vn-fg-muted)] hover:text-[var(--vn-fg)] hover:bg-[var(--vn-bg-subtle)] border border-transparent',
  danger:
    'bg-[var(--vn-danger-soft)] text-[var(--vn-danger)] hover:bg-[var(--vn-danger)] hover:text-[var(--vn-fg-inverse)] border border-transparent',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
  icon: 'h-9 w-9 p-0 justify-center',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'outline', size = 'md', loading, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          'inline-flex items-center justify-center font-medium transition-all duration-150 select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed vn-focus-ring',
          'rounded-[var(--vn-radius-sm)]',
          variantClasses[variant],
          sizeClasses[size],
          className,
        )}
        {...props}
      >
        {loading && (
          <span
            aria-hidden="true"
            className="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        )}
        {children}
      </button>
    );
  },
);
Button.displayName = 'Button';
