import Card from './Card';
import { Skeleton } from './Skeleton';

const TONES = {
  indigo: {
    chip: 'bg-indigo-50 text-indigo-600 ring-indigo-100',
    glow: 'hidden',
  },
  emerald: {
    chip: 'bg-emerald-50 text-emerald-600 ring-emerald-100',
    glow: 'hidden',
  },
  sky: {
    chip: 'bg-sky-50 text-sky-600 ring-sky-100',
    glow: 'hidden',
  },
  amber: {
    chip: 'bg-amber-50 text-amber-600 ring-amber-100',
    glow: 'hidden',
  },
  rose: {
    chip: 'bg-rose-50 text-rose-600 ring-rose-100',
    glow: 'hidden',
  },
  violet: {
    chip: 'bg-violet-50 text-violet-600 ring-violet-100',
    glow: 'hidden',
  },
};

export default function StatCard({
  icon: Icon,
  label,
  value,
  hint,
  tone = 'indigo',
  loading = false,
  badge,
  className = '',
  style,
}) {
  const colors = TONES[tone] ?? TONES.indigo;

  return (
    <Card className={`relative overflow-hidden p-5 ${className}`} style={style}>
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          {loading ? (
            <Skeleton className="mt-2.5 h-7 w-24" />
          ) : (
            <p className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900">{value}</p>
          )}
          {loading ? (
            <Skeleton className="mt-2 h-3 w-32" />
          ) : hint ? (
            <p className="mt-1 truncate text-xs text-slate-500">{hint}</p>
          ) : null}
        </div>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 ${colors.chip}`}>
          {Icon ? <Icon className="h-5 w-5" /> : null}
        </span>
      </div>
      {badge ? <div className="relative mt-3">{badge}</div> : null}
    </Card>
  );
}
