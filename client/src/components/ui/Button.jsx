import Spinner from './Spinner';

const VARIANTS = {
  primary:
    'brand-gradient text-white border border-transparent shadow-[0_12px_24px_-12px_rgba(37,99,235,0.85)] hover:brightness-[1.06] active:brightness-95',
  secondary:
    'border border-line-strong bg-white text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700',
  outline:
    'border border-line-strong bg-white text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700',
  ghost: 'text-ink-soft hover:bg-brand-50 hover:text-brand-700',
  danger: 'bg-coral text-white border border-coral hover:brightness-95 shadow-[0_12px_24px_-14px_rgba(240,68,56,0.8)]',
};

const SIZES = {
  sm: 'h-9 rounded-[10px] px-3 text-xs',
  md: 'h-11 rounded-[12px] px-5 text-sm',
  lg: 'h-12 rounded-[14px] px-6 text-sm',
};

export default function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`focus-ring inline-flex items-center justify-center gap-2 font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant] ?? VARIANTS.primary} ${SIZES[size] ?? SIZES.md} ${className}`}
      {...rest}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}
