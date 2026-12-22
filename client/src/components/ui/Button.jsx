import Spinner from './Spinner';

const VARIANTS = {
  primary: 'bg-brand-600 text-white border border-brand-600 hover:bg-brand-700 active:bg-brand-800',
  secondary: 'border border-line-strong bg-white text-ink hover:bg-paper-2 hover:border-ink/25',
  outline: 'border border-line-strong bg-white text-ink hover:bg-paper-2 hover:border-ink/25',
  ghost: 'text-ink-soft hover:bg-ink/5 hover:text-ink',
  danger: 'bg-coral text-white border border-coral hover:brightness-95',
};

const SIZES = {
  sm: 'h-9 rounded-[10px] px-3 text-xs',
  md: 'h-11 rounded-[12px] px-5 text-sm',
  lg: 'h-12 rounded-[12px] px-6 text-sm',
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
      className={`focus-ring inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTS[variant] ?? VARIANTS.primary} ${SIZES[size] ?? SIZES.md} ${className}`}
      {...rest}
    >
      {loading ? <Spinner className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}
