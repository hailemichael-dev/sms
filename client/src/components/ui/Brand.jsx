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
        className={`flex ${s.box} shrink-0 items-center justify-center overflow-hidden rounded-[10px] border ${
          dark ? 'border-white/15 bg-white p-1' : 'border-line bg-white p-0.5'
        }`}
      >
        <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
      </span>
      {compact ? null : (
        <div className="min-w-0">
          <p className={`${s.title} font-bold leading-tight tracking-[-0.01em] ${dark ? 'text-white' : 'text-ink'}`}>
            SMS Portal
          </p>
          <p className={`${s.sub} truncate ${dark ? 'text-white/60' : 'text-muted'}`}>{subtitle}</p>
        </div>
      )}
    </div>
  );
}
