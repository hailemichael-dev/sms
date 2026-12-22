import Card from './Card';
import { Skeleton } from './Skeleton';
import { TONES, TONE_ALIAS } from '../../lib/tones';

// Stat cards follow the reference dashboard: a coloured icon tile, a bold figure and
// a soft pastel wave tucked into the lower-right corner.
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
  const t = TONES[TONE_ALIAS[tone] ?? 'brand'] ?? TONES.brand;

  return (
    <Card className={`relative overflow-hidden px-5 py-5 ${className}`} style={style}>
      <svg
        className="pointer-events-none absolute -bottom-1 -right-2 h-[94px] w-[176px]"
        viewBox="0 0 176 94"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M0 84 C 34 84 46 50 76 50 C 106 50 110 72 136 63 C 154 57 162 34 176 20 L176 94 L0 94 Z"
          fill={t.waveB}
          opacity="0.6"
        />
        <path
          d="M20 94 C 54 94 64 66 94 66 C 124 66 134 84 176 54 L176 94 Z"
          fill={t.waveA}
          opacity="0.3"
        />
      </svg>
      <span
        className="absolute bottom-6 left-0 top-6 w-[3px] rounded-r-full"
        style={{ backgroundColor: t.hex }}
        aria-hidden="true"
      />

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold leading-snug text-ink-soft">{label}</p>
          {loading ? (
            <Skeleton className="mt-3 h-8 w-24" />
          ) : (
            <p className="tabular mt-2 text-[30px] font-extrabold leading-none tracking-[-0.03em] text-ink">{value}</p>
          )}
        </div>
        {Icon ? (
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${t.tile}`}>
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
        ) : null}
      </div>

      {loading ? (
        <Skeleton className="relative mt-3 h-3 w-32" />
      ) : hint ? (
        <p className="relative mt-2.5 flex items-start gap-1.5 text-xs leading-snug text-muted">
          <span className="mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: t.hex }} aria-hidden="true" />
          <span className="min-w-0">{hint}</span>
        </p>
      ) : null}
      {badge ? <div className="relative mt-3">{badge}</div> : null}
    </Card>
  );
}
