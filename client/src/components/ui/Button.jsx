import Spinner from './Spinner';

const VARIANTS = {
  primary: 'bg-brand-600 text-white border border-brand-600 hover:bg-brand-700 active:bg-brand-800 shadow-xs',
  secondary: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 hover:border-slate-400',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  danger: 'bg-rose-700 text-white border border-rose-700 hover:bg-rose-800 active:bg-rose-900 shadow-xs',
};

const SIZES = {
  sm: 'h-9 rounded-lg px-3 text-xs',
  md: 'h-11 rounded-lg px-5 text-sm',
  lg: 'h-12 rounded-xl px-6 text-sm',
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
