import { useEffect, useState } from 'react';
import { C, SERIES } from './palette';
import { LegendRows } from './ChartCard';

const TAU = Math.PI * 2;

const polar = (cx, cy, r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];

// Annular sector between angles a0 and a1 (radians, 0 = 3 o'clock, clockwise).
function ringPath(cx, cy, r0, r1, a0, a1) {
  const sweep = Math.min(a1 - a0, TAU - 0.002);
  if (sweep <= 0.0005) return '';
  const large = sweep > Math.PI ? 1 : 0;
  const [x0o, y0o] = polar(cx, cy, r1, a0);
  const [x1o, y1o] = polar(cx, cy, r1, a0 + sweep);
  const [x1i, y1i] = polar(cx, cy, r0, a0 + sweep);
  const [x0i, y0i] = polar(cx, cy, r0, a0);
  return `M ${x0o} ${y0o} A ${r1} ${r1} 0 ${large} 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${r0} ${r0} 0 ${large} 0 ${x0i} ${y0i} Z`;
}

function arcStroke(cx, cy, r, a0, a1) {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  const large = a1 - a0 > Math.PI ? 1 : 0;
  return `M ${x0} ${y0} A ${r} ${r} 0 ${large} 1 ${x1} ${y1}`;
}

function useMounted(delay = 40) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), delay);
    return () => clearTimeout(t);
  }, [delay]);
  return mounted;
}

/* ── Donut ─────────────────────────────────────────────────────────────── */
export function DonutChart({
  data = [],
  centerLabel,
  centerValue,
  formatValue = (v) => v,
  size = 188,
  thickness = 24,
  className = '',
}) {
  const [hover, setHover] = useState(null);
  const clean = data.filter((d) => Number(d.value) > 0);
  const total = clean.reduce((s, d) => s + Number(d.value), 0);
  if (!total) return null;

  const cx = size / 2;
  const cy = size / 2;
  const r1 = size / 2 - 5;
  const r0 = r1 - thickness;
  const gap = clean.length > 1 ? 0.035 : 0;
  const fracs = clean.map((d) => Number(d.value) / total);
  const segs = clean.map((d, i) => {
    const before = fracs.slice(0, i).reduce((sum, f) => sum + f, 0);
    const frac = fracs[i];
    const a0 = -Math.PI / 2 + before * TAU + gap / 2;
    const a1 = -Math.PI / 2 + (before + frac) * TAU - gap / 2;
    return { ...d, a0, a1, i, pct: Math.round(frac * 100) };
  });
  const active = hover !== null ? segs[hover] : null;

  return (
    <div className={className}>
      <div className="relative mx-auto" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={centerLabel || 'Donut chart'}>
          {segs.map((s) => (
            <path
              key={s.key ?? s.label ?? s.name ?? s.i}
              d={ringPath(cx, cy, r0, hover === s.i ? r1 + 3 : r1, s.a0, s.a1)}
              fill={s.color || SERIES[s.i % SERIES.length]}
              className="chart-anim cursor-pointer"
              onMouseEnter={() => setHover(s.i)}
              onMouseLeave={() => setHover(null)}
            >
              <title>{`${s.label ?? s.name}: ${formatValue(s.value)}`}</title>
            </path>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="tabular text-[26px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {active ? formatValue(active.value) : centerValue}
          </p>
          <p className="mt-1.5 max-w-[104px] truncate text-[11px] font-medium text-muted">
            {active ? active.label ?? active.name : centerLabel}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ── Radial gauge (270° arc) ───────────────────────────────────────────── */
export function RadialGauge({
  value,
  max = 100,
  label,
  sublabel,
  displayValue,
  size = 200,
  thickness = 14,
  color = C.cobalt,
  track = C.grid,
  className = '',
}) {
  const mounted = useMounted(80);
  const pct = Math.max(0, Math.min(100, (Number(value) || 0) / (max || 1) * 100));
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2 - thickness / 2 - 8;
  const start = Math.PI * 0.75;
  const end = Math.PI * 2.25;
  const d = arcStroke(cx, cy, r, start, end);
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = start + ((end - start) * i) / 10;
    const [x0, y0] = polar(cx, cy, r - thickness / 2 - 4, a);
    const [x1, y1] = polar(cx, cy, r - thickness / 2 - 8, a);
    return { x0, y0, x1, y1, on: i / 10 <= pct / 100 + 0.0001 };
  });

  return (
    <div className={`flex flex-col items-center ${className}`}>
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="img" aria-label={`${label || 'Gauge'}: ${displayValue ?? `${Math.round(pct)}%`}`}>
          {ticks.map((t, i) => (
            <line
              key={i}
              x1={t.x0}
              y1={t.y0}
              x2={t.x1}
              y2={t.y1}
              stroke={t.on ? color : C.line}
              strokeWidth={1.5}
              strokeLinecap="round"
              opacity={t.on ? 0.75 : 0.9}
            />
          ))}
          <path d={d} fill="none" stroke={track} strokeWidth={thickness} strokeLinecap="round" />
          <path
            d={d}
            fill="none"
            stroke={color}
            strokeWidth={thickness}
            strokeLinecap="round"
            pathLength="100"
            strokeDasharray="100"
            strokeDashoffset={mounted ? 100 - pct : 100}
            className="chart-anim"
          />
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="tabular text-[34px] font-semibold leading-none tracking-[-0.03em] text-ink">
            {displayValue ?? `${Math.round(pct)}%`}
          </p>
          {label ? <p className="mt-2 max-w-[128px] text-[12px] font-medium leading-snug text-ink-soft">{label}</p> : null}
          {sublabel ? <p className="mt-0.5 max-w-[128px] text-[11px] leading-snug text-muted">{sublabel}</p> : null}
        </div>
      </div>
    </div>
  );
}

/* ── Single stacked share bar ──────────────────────────────────────────── */
export function StackedBar({ segments = [], total, height = 12, className = '' }) {
  const sum = total ?? segments.reduce((s, d) => s + Math.max(0, Number(d.value) || 0), 0);
  const clean = segments.filter((s) => Number(s.value) > 0);
  if (!sum || !clean.length) return null;

  return (
    <div className={className}>
      <div
        className="flex w-full overflow-hidden rounded-full bg-paper"
        style={{ height }}
        role="img"
        aria-label={clean.map((s) => `${s.label}: ${s.value}`).join(', ')}
      >
        {clean.map((s, i) => (
          <div
            key={s.key ?? s.label}
            title={`${s.label}: ${s.value}`}
            className="h-full"
            style={{
              width: `${(Number(s.value) / sum) * 100}%`,
              backgroundColor: s.color || SERIES[i % SERIES.length],
              borderRight: i < clean.length - 1 ? '2px solid #ffffff' : 'none',
            }}
          />
        ))}
      </div>
    </div>
  );
}

/* ── Ranked horizontal bars ────────────────────────────────────────────── */
export function HorizontalBars({
  data = [],
  formatValue = (v) => v,
  accentIndex = 0,
  className = '',
}) {
  const clean = data.filter((d) => d && d.label !== undefined);
  const max = Math.max(1, ...clean.map((d) => Number(d.value) || 0));

  return (
    <ul className={`space-y-3.5 ${className}`}>
      {clean.map((d, i) => {
        const v = Number(d.value) || 0;
        const pct = v > 0 ? Math.max(2, (v / max) * 100) : 0;
        const color = d.color || (i === accentIndex ? C.cobalt : C.stone);
        return (
          <li key={d.key ?? d.label ?? i} className="group">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate font-medium text-ink-soft">{d.label}</span>
              <span className="tabular shrink-0 font-mono text-[11.5px] font-semibold text-ink">{formatValue(v, d)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-paper">
              <div
                className="chart-bar-grow h-full rounded-full"
                style={{ width: `${pct}%`, backgroundColor: color, animationDelay: `${i * 55}ms` }}
              />
            </div>
            {d.meta ? <p className="mt-1 truncate text-[11px] text-muted">{d.meta}</p> : null}
          </li>
        );
      })}
    </ul>
  );
}

/* ── Bullet bars: progress against a total ─────────────────────────────── */
export function BulletBars({
  data = [],
  formatValue = (v) => v,
  formatShare = (v) => `${Math.round(v)}%`,
  className = '',
}) {
  const clean = data.filter((d) => d && d.label !== undefined);
  if (!clean.length) return null;

  return (
    <ul className={`space-y-4 ${className}`}>
      {clean.map((d, i) => {
        const max = Math.max(0, Number(d.max) || 0);
        const value = Math.max(0, Number(d.value) || 0);
        const share = d.share !== undefined ? Number(d.share) : max > 0 ? (value / max) * 100 : 0;
        const pct = Math.max(0, Math.min(100, share));
        return (
          <li key={d.key ?? d.label ?? i}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate font-medium text-ink-soft">{d.label}</span>
              <span className="tabular shrink-0 font-mono text-[11.5px] font-semibold text-ink">
                {formatShare(share)}
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-paper">
              <div
                className="chart-bar-grow h-full rounded-full"
                style={{
                  width: `${pct}%`,
                  backgroundColor: d.color || C.cobalt,
                  animationDelay: `${i * 55}ms`,
                }}
              />
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-3 text-[11px] text-muted">
              <span className="truncate">{formatValue(value, d)} collected</span>
              <span className="tabular shrink-0 font-mono">{formatValue(max, d)} billed</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Rows of mini radial arcs ──────────────────────────────────────────── */
function MiniArc({ pct, color }) {
  const mounted = useMounted(90);
  const r = 14;
  const d = arcStroke(18, 18, r, Math.PI * 0.75, Math.PI * 2.25);
  return (
    <svg viewBox="0 0 36 36" width="36" height="36" className="shrink-0" aria-hidden="true">
      <path d={d} fill="none" stroke={C.grid} strokeWidth="4" strokeLinecap="round" />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        pathLength="100"
        strokeDasharray="100"
        strokeDashoffset={mounted ? 100 - pct : 100}
        className="chart-anim"
      />
    </svg>
  );
}

export function RadialBars({ data = [], formatValue = (v) => `${Math.round(v)}%`, className = '' }) {
  return (
    <ul className={`divide-y divide-line/70 ${className}`}>
      {data.map((d, i) => {
        const pct = Math.max(0, Math.min(100, Number(d.value) || 0));
        const color = d.color || C.cobalt;
        return (
          <li key={d.key ?? d.label ?? i} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
            <MiniArc pct={pct} color={color} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12.5px] font-medium text-ink">{d.label}</p>
              {d.meta ? <p className="truncate text-[11px] text-muted">{d.meta}</p> : null}
            </div>
            <span className="tabular font-mono text-[12px] font-semibold text-ink">{formatValue(pct, d)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Centered pipeline funnel ──────────────────────────────────────────── */
export function FunnelChart({ stages = [], formatValue = (v) => v, className = '' }) {
  const max = Math.max(1, ...stages.map((s) => Number(s.value) || 0));
  const colors = [C.cobalt, C.sky, C.cyan, C.teal, C.plum];

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {stages.map((s, i) => {
        const v = Number(s.value) || 0;
        const pct = v > 0 ? Math.max(8, (v / max) * 100) : 0;
        const color = s.color || colors[Math.min(i, colors.length - 1)];
        return (
          <div key={s.key ?? s.label} className="group">
            <div className="mb-1 flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-ink-soft">{s.label}</span>
              <span className="tabular font-mono text-[11.5px] font-semibold text-ink">{formatValue(v, s)}</span>
            </div>
            <div className="flex h-6 items-center rounded-[8px] bg-paper">
              <div
                className="chart-bar-grow h-3.5 rounded-full"
                style={{ width: `${pct}%`, backgroundColor: color, minWidth: v > 0 ? 10 : 0, animationDelay: `${i * 70}ms` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ── Semi-circular fan chart ───────────────────────────────────────────── */
export function PolarFan({
  data = [],
  centerLabel = 'Total',
  centerValue,
  formatValue = (v) => v,
  className = '',
  columns = 2,
}) {
  const [hover, setHover] = useState(null);
  const clean = data.filter((d) => Number(d.value) > 0);
  const total = clean.reduce((s, d) => s + Number(d.value), 0);
  if (!total) return null;

  const W = 280;
  const H = 164;
  const cx = W / 2;
  const cy = H - 14;
  const r1 = 128;
  const r0 = 54;
  const gap = clean.length > 1 ? 0.04 : 0;
  const fracs = clean.map((d) => Number(d.value) / total);
  const segs = clean.map((d, i) => {
    const before = fracs.slice(0, i).reduce((sum, f) => sum + f, 0);
    const frac = fracs[i];
    const a0 = Math.PI + before * Math.PI + gap / 2;
    const a1 = Math.PI + (before + frac) * Math.PI - gap / 2;
    return { ...d, a0, a1, i, pct: Math.round(frac * 100) };
  });
  const active = hover !== null ? segs[hover] : null;
  const centerText = centerValue === undefined || centerValue === null ? '' : String(centerValue);
  const centerFont = centerText.length > 7 ? 13 : centerText.length > 5 ? 15 : centerText.length > 3 ? 18 : 22;

  return (
    <div className={className}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className="mx-auto block max-w-[300px]"
        role="img"
        aria-label={`${centerLabel}: ${centerValue}`}
      >
        {segs.map((s) => (
          <path
            key={s.key ?? s.label}
            d={ringPath(cx, cy, r0, hover === s.i ? r1 + 4 : r1, s.a0, s.a1)}
            fill={s.color || SERIES[s.i % SERIES.length]}
            className="chart-anim cursor-pointer"
            onMouseEnter={() => setHover(s.i)}
            onMouseLeave={() => setHover(null)}
          >
            <title>{`${s.label}: ${formatValue(s.value)}`}</title>
          </path>
        ))}
        <text x={cx} y={cy - 26} textAnchor="middle" style={{ font: `700 ${centerFont}px "Plus Jakarta Sans", sans-serif`, fill: C.ink }}>
          {centerText}
        </text>
        <text x={cx} y={cy - 8} textAnchor="middle" style={{ font: '500 10px "Plus Jakarta Sans", sans-serif', fill: C.muted }}>
          {active ? active.label : centerLabel}
        </text>
      </svg>
      <LegendRows
        className="mt-3"
        columns={columns}
        formatValue={formatValue}
        items={clean.map((d, i) => ({
          label: d.label,
          value: d.value,
          color: d.color || SERIES[i % SERIES.length],
          share: Math.round((Number(d.value) / total) * 100),
        }))}
      />
    </div>
  );
}
