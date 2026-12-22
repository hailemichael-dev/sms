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
        className={`flex ${s.box} shrink-0 items-center justify-center overflow-hidden rounded-xl border ${
          dark ? 'border-white/15 bg-white p-1' : 'border-slate-200 bg-white p-0.5'
        }`}
      >
        <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
      </span>
      {compact ? null : (
        <div>
          <p className={`${s.title} font-bold tracking-tight ${dark ? 'text-white' : 'text-navy-900'}`}>
            <span className={dark ? 'text-white' : 'text-brand-700'}>SMS</span>
            <span className={dark ? 'text-white/40' : 'text-slate-300'}> · </span>
            <span className={dark ? 'text-white/90' : 'text-slate-800'}>PORTAL</span>
          </p>
          <p className={`${s.sub} ${dark ? 'text-slate-300' : 'text-slate-500'}`}>{subtitle}</p>
        </div>
      )}
    </div>
  );
}
