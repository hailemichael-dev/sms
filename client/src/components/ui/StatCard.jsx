import Card from './Card';
import { Skeleton } from './Skeleton';

// Stat cards are numbers. A quiet label, a large tabular figure and one line of context.
const DOT = {
  indigo: 'bg-brand-600',
  emerald: 'bg-teal',
  sky: 'bg-brand-400',
  amber: 'bg-gold-500',
  rose: 'bg-coral',
  violet: 'bg-plum',
  slate: 'bg-muted',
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
  return (
    <Card className={`relative overflow-hidden px-5 py-5 ${className}`} style={style}>
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-[12.5px] font-medium text-muted">{label}</p>
        {Icon ? <Icon className="h-4 w-4 shrink-0 text-muted/70" aria-hidden="true" /> : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-8 w-24" />
      ) : (
        <p className="tabular mt-2 text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">{value}</p>
      )}
      {loading ? (
        <Skeleton className="mt-3 h-3 w-32" />
      ) : hint ? (
        <p className="mt-2.5 flex items-center gap-1.5 truncate text-xs text-muted">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT[tone] ?? DOT.indigo}`} aria-hidden="true" />
          <span className="truncate">{hint}</span>
        </p>
      ) : null}
      {badge ? <div className="relative mt-3">{badge}</div> : null}
    </Card>
  );
}
