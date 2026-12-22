const SIZES = {
  sm: { box: 'h-9 w-9', title: 'text-sm', sub: 'text-[11px]' },
  md: { box: 'h-11 w-11', title: 'text-base', sub: 'text-xs' },
  lg: { box: 'h-14 w-14', title: 'text-lg', sub: 'text-sm' },
};

export default function Brand({
  size = 'md',
  subtitle = 'School Management System',
  layout = 'row',
  compact = false,
  dark = false,
}) {
  const s = SIZES[size] ?? SIZES.md;

  return (
    <div className={layout === 'row' ? 'flex items-center gap-3' : 'flex flex-col items-center gap-3 text-center'}>
      <span
        className={`flex ${s.box} shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-white ${
          dark ? 'shadow-[0_8px_20px_-10px_rgba(255,255,255,0.35)] ring-1 ring-white/20' : 'shadow-[0_10px_22px_-14px_rgba(37,99,235,0.45)] ring-1 ring-line'
        }`}
      >
        <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
      </span>
      {compact ? null : (
        <div className="min-w-0">
          <p className={`${s.title} font-extrabold leading-tight tracking-[-0.02em] ${dark ? 'text-white' : 'text-ink'}`}>
            SMS Portal
          </p>
          <p className={`${s.sub} truncate ${dark ? 'text-white/60' : 'text-muted'}`}>{subtitle}</p>
        </div>
      )}
    </div>
  );
}
