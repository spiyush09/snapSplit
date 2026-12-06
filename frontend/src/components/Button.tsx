import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost';
export type ButtonSize = 'md' | 'lg';

/** Class list for a button-looking element (also used on <a> and <label>). */
export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', extra = ''): string {
  const base =
    'inline-flex select-none items-center justify-center gap-2 rounded-btn font-semibold transition-[transform,background-color,border-color,color,filter] duration-150 cursor-pointer disabled:cursor-not-allowed';
  const sizes: Record<ButtonSize, string> = {
    md: 'min-h-[44px] px-4 text-[15px]',
    lg: 'min-h-[56px] px-6 text-base',
  };
  const variants: Record<ButtonVariant, string> = {
    primary:
      'bg-accent text-on-accent hover:brightness-105 active:scale-[0.97] active:bg-accent-press disabled:bg-surface-2 disabled:text-mute disabled:hover:brightness-100 disabled:active:scale-100',
    secondary:
      'border border-line bg-transparent text-ink hover:border-accent active:scale-[0.97] disabled:text-mute disabled:hover:border-line',
    ghost: 'bg-transparent text-sub hover:text-ink disabled:text-mute',
  };
  return `${base} ${sizes[size]} ${variants[variant]} ${extra}`;
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  iconRight?: ReactNode;
  block?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', icon, iconRight, block, className = '', children, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={buttonClass(variant, size, `${block ? 'w-full' : ''} ${className}`)} {...rest}>
      {icon}
      {variant === 'ghost' ? <span className="link-underline">{children}</span> : children}
      {iconRight}
    </button>
  );
});

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Required: icon-only buttons need an accessible name. */
  label: string;
  tone?: 'default' | 'danger' | 'accent';
}

/** 44×44 icon-only button. */
export function IconButton({ label, tone = 'default', className = '', children, type = 'button', ...rest }: IconButtonProps) {
  const tones = {
    default: 'text-sub hover:bg-surface-2 hover:text-ink',
    danger: 'text-mute hover:bg-surface-2 hover:text-danger',
    accent: 'bg-accent text-on-accent hover:brightness-105 active:bg-accent-press disabled:bg-surface-2 disabled:text-mute',
  };
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-btn transition-[transform,background-color,color] duration-150 active:scale-[0.94] ${tones[tone]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
