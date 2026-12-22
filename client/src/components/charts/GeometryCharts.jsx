import { useMemo, useState } from 'react';
import { C, SERIES, niceMax, inkOn } from './palette';
import { LegendRows } from './ChartCard';

/* ── Bubble / scatter plot ─────────────────────────────────────────────── */
export function BubbleChart({
  points = [],
  xLabel = 'X',
  yLabel = 'Y',
  formatX = (v) => v,
  formatY = (v) => v,
  className = '',
}) {
  const [hover, setHover] = useState(null);
  const clean = points.filter((p) => p && p.label !== undefined);
  if (!clean.length) return null;

  const W = 560;
  const H = 270;
  const m = { l: 44, r: 20, t: 16, b: 38 };
  const iw = W - m.l - m.r;
  const ih = H - m.t - m.b;
  const maxX = niceMax(Math.max(...clean.map((p) => Number(p.x) || 0)), 4) || 4;
  const maxY = niceMax(Math.max(...clean.map((p) => Number(p.y) || 0)), 4) || 4;
  const maxSize = Math.max(1, ...clean.map((p) => Number(p.size) || 1));
  const sx = (v) => m.l + (Math.max(0, Number(v) || 0) / maxX) * iw;
  const sy = (v) => m.t + ih - (Math.max(0, Number(v) || 0) / maxY) * ih;
  const radius = (s) => 7 + Math.sqrt((Number(s) || 1) / maxSize) * 21;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const active = hover !== null ? clean[hover] : null;

  return (
    <div className={`relative ${className}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`${yLabel} against ${xLabel}`}>
        {ticks.map((t) => (
          <g key={`y-${t}`}>
            <line x1={m.l} x2={W - m.r} y1={sy(maxY * t)} y2={sy(maxY * t)} stroke={C.grid} strokeWidth="1" />
            <text x={m.l - 8} y={sy(maxY * t) + 3.5} textAnchor="end" style={{ font: '500 10px "JetBrains Mono", monospace', fill: C.muted }}>
              {formatY(Math.round(maxY * t))}
            </text>
          </g>
        ))}
        {ticks.map((t) => (
          <g key={`x-${t}`}>
            <line x1={sx(maxX * t)} x2={sx(maxX * t)} y1={m.t} y2={m.t + ih} stroke={C.grid} strokeWidth="1" />
            <text x={sx(maxX * t)} y={H - 14} textAnchor="middle" style={{ font: '500 10px "JetBrains Mono", monospace', fill: C.muted }}>
              {formatX(Math.round(maxX * t))}
            </text>
          </g>
        ))}
        <line x1={m.l} x2={W - m.r} y1={m.t + ih} y2={m.t + ih} stroke={C.line} strokeWidth="1" />
        <line x1={m.l} x2={m.l} y1={m.t} y2={m.t + ih} stroke={C.line} strokeWidth="1" />

        {clean.map((p, i) => {
          const cx = sx(p.x);
          const cy = sy(p.y);
          const r = radius(p.size);
          const color = p.color || C.cobalt;
          return (
            <g
              key={`${p.label}-${i}`}
              className="cursor-pointer"
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              opacity={hover === null || hover === i ? 1 : 0.55}
            >
              <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity="0.78" stroke="#ffffff" strokeWidth="2" className="chart-anim" />
              <text
                x={cx}
                y={cy - r - 5}
                textAnchor="middle"
                style={{ font: '600 11px "Plus Jakarta Sans", sans-serif', fill: C.inkSoft, pointerEvents: 'none' }}
              >
                {String(p.label).length > 10 ? `${String(p.label).slice(0, 9)}…` : p.label}
              </text>
              <title>{`${p.label}: ${formatX(p.x)} ${xLabel}, ${formatY(p.y)} ${yLabel}${p.meta ? `, ${p.meta}` : ''}`}</title>
            </g>
          );
        })}
      </svg>
      <p className="mt-1 text-center text-[11px] text-muted">
        {xLabel} <span className="mx-1 text-line-strong">·</span> bubble size = {active ? active.meta || 'volume' : 'volume'}
      </p>
      {active ? (
        <div className="pointer-events-none absolute right-3 top-2 rounded-[10px] border border-line bg-white/95 px-3 py-2 text-[11px] shadow-[0_12px_30px_-18px_rgba(26,28,33,0.4)]">
          <p className="font-semibold text-ink">{active.label}</p>
          <p className="mt-0.5 font-mono text-[10.5px] text-ink-soft">
            {formatX(active.x)} {xLabel} · {formatY(active.y)} {yLabel}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/* ── Treemap (squarified) ──────────────────────────────────────────────── */
function squarify(items, x, y, w, h) {
  const total = items.reduce((s, d) => s + d.value, 0);
  if (!total || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const nodes = items
    .map((d, i) => ({ ...d, i, area: Math.max(0, Number(d.value) || 0) * scale }))
    .filter((d) => d.area > 0)
    .sort((a, b) => b.area - a.area);
  const rects = [];
  let rx = x;
  let ry = y;
  let rw = w;
  let rh = h;
  let row = [];

  const worst = (r, side) => {
    const sum = r.reduce((s, d) => s + d.area, 0);
    const max = Math.max(...r.map((d) => d.area));
    const min = Math.min(...r.map((d) => d.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };

  const place = (r) => {
    const sum = r.reduce((s, d) => s + d.area, 0);
    if (rw >= rh) {
      const colW = sum / rh;
      let cy = ry;
      r.forEach((d) => {
        const hh = d.area / colW;
        rects.push({ ...d, x: rx, y: cy, w: colW, h: hh });
        cy += hh;
      });
      rx += colW;
      rw -= colW;
    } else {
      const rowH = sum / rw;
      let cx = rx;
      r.forEach((d) => {
        const ww = d.area / rowH;
        rects.push({ ...d, x: cx, y: ry, w: ww, h: rowH });
        cx += ww;
      });
      ry += rowH;
      rh -= rowH;
    }
  };

  let i = 0;
  while (i < nodes.length) {
    const side = Math.min(rw, rh);
    if (!row.length) {
      row.push(nodes[i++]);
      continue;
    }
    const current = worst(row, side);
    const next = worst([...row, nodes[i]], side);
    if (next <= current) {
      row.push(nodes[i++]);
    } else {
      place(row);
      row = [];
    }
  }
  if (row.length) place(row);
  return rects;
}

export function TreemapChart({ data = [], formatValue = (v) => v, className = '' }) {
  const clean = data.filter((d) => d && d.label !== undefined && Number(d.value) > 0);
  const rects = useMemo(() => squarify(clean, 0, 0, 560, 250), [clean]);
  if (!clean.length) return null;

  const defaultColors = [C.cobalt, C.cyan, C.teal, C.plum, C.gold, C.coral, C.pink];

  return (
    <svg viewBox="0 0 560 250" className={`block h-auto w-full ${className}`} role="img" aria-label="Treemap">
      {rects.map((r) => {
        const color = r.color || defaultColors[r.i % defaultColors.length];
        const text = inkOn(color);
        const x = r.x + 2;
        const y = r.y + 2;
        const w = Math.max(0, r.w - 4);
        const h = Math.max(0, r.h - 4);
        const maxChars = Math.max(3, Math.floor((w - 16) / 6.4));
        const label = String(r.label).length > maxChars ? `${String(r.label).slice(0, maxChars - 1)}…` : r.label;
        return (
          <g key={`${r.label}-${r.i}`} className="cursor-pointer">
            <rect x={x} y={y} width={w} height={h} rx="8" fill={color} />
            {w > 58 && h > 34 ? (
              <>
                <text x={x + 10} y={y + 20} style={{ font: '600 11px "Plus Jakarta Sans", sans-serif', fill: text, pointerEvents: 'none' }}>
                  {label}
                </text>
                {h > 48 ? (
                  <text
                    x={x + 10}
                    y={y + 36}
                    style={{ font: '500 10.5px "JetBrains Mono", monospace', fill: text, opacity: 0.85, pointerEvents: 'none' }}
                  >
                    {formatValue(r.value, r)}
                  </text>
                ) : null}
              </>
            ) : null}
            <title>{`${r.label}: ${formatValue(r.value, r)}`}</title>
          </g>
        );
      })}
    </svg>
  );
}

/* ── Sunburst (two rings) ──────────────────────────────────────────────── */
export function SunburstChart({
  groups = [],
  centerLabel = 'Total',
  centerValue,
  formatValue = (v) => v,
  className = '',
}) {
  const [hover, setHover] = useState(null);
  const clean = groups
    .map((g) => ({
      ...g,
      children: (g.children || []).filter((c) => Number(c.value) > 0),
    }))
    .filter((g) => g.children.length > 0);
  const total = clean.reduce((s, g) => s + g.children.reduce((x, c) => x + Number(c.value), 0), 0);
  if (!total) return null;

  const W = 280;
  const cx = 140;
  const cy = 140;
  const r0 = 48;
  const r1 = 86;
  const r2 = 126;
  const gap = 0.02;

  let gCursor = -Math.PI / 2;
  const groupSegs = [];
  const leafSegs = [];
  clean.forEach((g, gi) => {
    const gTotal = g.children.reduce((x, c) => x + Number(c.value), 0);
    const gStart = gCursor;
    const gEnd = gStart + (gTotal / total) * Math.PI * 2;
    groupSegs.push({
      name: g.name,
      value: gTotal,
      color: g.color || SERIES[gi % SERIES.length],
      a0: gStart + gap / 2,
      a1: gEnd - gap / 2,
    });
    let cCursor = gStart;
    g.children.forEach((c, ci) => {
      const cEnd = cCursor + (Number(c.value) / total) * Math.PI * 2;
      leafSegs.push({
        group: g.name,
        name: c.name,
        value: Number(c.value),
        color: c.color || g.color || SERIES[gi % SERIES.length],
        opacity: Math.max(0.52, 1 - ci * 0.17),
        a0: cCursor + gap / 2,
        a1: cEnd - gap / 2,
      });
      cCursor = cEnd;
    });
    gCursor = gEnd;
  });

  const active = hover;

  return (
    <div className={className}>
      <div className="relative mx-auto w-full max-w-[260px]">
        <svg viewBox={`0 0 ${W} ${W}`} className="block h-auto w-full" role="img" aria-label={centerLabel}>
          {groupSegs.map((s, i) => (
            <path
              key={`g-${s.name}-${i}`}
              d={ringPathLocal(cx, cy, r0, r1, s.a0, s.a1)}
              fill={s.color}
              onMouseEnter={() => setHover({ name: s.name, value: s.value, color: s.color })}
              onMouseLeave={() => setHover(null)}
              className="chart-anim cursor-pointer"
            >
              <title>{`${s.name}: ${formatValue(s.value)}`}</title>
            </path>
          ))}
          {leafSegs.map((s, i) => (
            <path
              key={`l-${s.name}-${i}`}
              d={ringPathLocal(cx, cy, r1 + 2, hover?.name === s.name && hover?.leaf ? r2 + 3 : r2, s.a0, s.a1)}
              fill={s.color}
              fillOpacity={s.opacity}
              onMouseEnter={() => setHover({ name: s.name, leaf: true, value: s.value, color: s.color })}
              onMouseLeave={() => setHover(null)}
              className="chart-anim cursor-pointer"
            >
              <title>{`${s.name} · ${s.group}: ${formatValue(s.value)}`}</title>
            </path>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <p className="tabular text-[26px] font-semibold leading-none tracking-[-0.02em] text-ink">
            {active ? formatValue(active.value) : centerValue}
          </p>
          <p className="mt-1.5 max-w-[88px] truncate text-[10.5px] font-medium text-muted">
            {active ? active.name : centerLabel}
          </p>
        </div>
      </div>
      <LegendRows
        className="mt-4"
        columns={2}
        formatValue={formatValue}
        items={groupSegs.map((g) => ({
          label: g.name,
          value: g.value,
          color: g.color,
          share: Math.round((g.value / total) * 100),
        }))}
      />
    </div>
  );
}

function ringPathLocal(cx, cy, r0, r1, a0, a1) {
  const TAU = Math.PI * 2;
  const sweep = Math.min(a1 - a0, TAU - 0.002);
  if (sweep <= 0.0005) return '';
  const large = sweep > Math.PI ? 1 : 0;
  const p = (r, a) => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  const [x0o, y0o] = p(r1, a0);
  const [x1o, y1o] = p(r1, a0 + sweep);
  const [x1i, y1i] = p(r0, a0 + sweep);
  const [x0i, y0i] = p(r0, a0);
  return `M ${x0o} ${y0o} A ${r1} ${r1} 0 ${large} 1 ${x1o} ${y1o} L ${x1i} ${y1i} A ${r0} ${r0} 0 ${large} 0 ${x0i} ${y0i} Z`;
}

/* ── Activity calendar heatmap ─────────────────────────────────────────── */
const HEAT_COLORS = ['#EDF2FC', '#CFE0FF', '#9DBEFF', '#5B8DEF', '#2563EB'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ActivityHeatmap({ days = [], className = '' }) {
  const clean = days.filter((d) => d && d.date);
  if (!clean.length) return null;

  const parsed = clean.map((d) => {
    const dt = new Date(`${d.date}T12:00:00`);
    return { ...d, dt, value: Number(d.total) || 0 };
  });
  // Lay the days out as calendar weeks: weekdays across, weeks down.
  const firstDow = (parsed[0].dt.getDay() + 6) % 7; // Monday = 0
  const slots = [...Array(firstDow).fill(null), ...parsed];
  while (slots.length % 7 !== 0) slots.push(null);
  const rows = [];
  for (let i = 0; i < slots.length; i += 7) rows.push(slots.slice(i, i + 7));

  const max = Math.max(1, ...parsed.map((c) => c.value));
  const level = (v) => (v <= 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  const short = (dt) => dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return (
    <div className={className}>
      <div
        className="grid grid-cols-7 gap-1.5"
        role="img"
        aria-label={`Daily activity from ${short(parsed[0].dt)} to ${short(parsed[parsed.length - 1].dt)}`}
      >
        {WEEKDAYS.map((label) => (
          <span key={label} className="pb-1 text-center text-[10px] font-medium text-muted">
            {label}
          </span>
        ))}
        {rows.flatMap((row, r) =>
          row.map((c, i) =>
            c ? (
              <div
                key={c.date}
                title={`${c.dt.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}: ${c.value} action${c.value === 1 ? '' : 's'}`}
                className="aspect-square w-full rounded-[6px]"
                style={{ backgroundColor: HEAT_COLORS[level(c.value)] }}
              />
            ) : (
              <div key={`pad-${r}-${i}`} className="aspect-square w-full" aria-hidden="true" />
            ),
          ),
        )}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[10.5px] text-muted">
        <span className="tabular font-mono">
          {short(parsed[0].dt)} – {short(parsed[parsed.length - 1].dt)}
        </span>
        <span className="flex items-center gap-1.5">
          <span>Quieter</span>
          {HEAT_COLORS.map((color) => (
            <span key={color} className="h-3 w-3 rounded-[3px]" style={{ backgroundColor: color }} aria-hidden="true" />
          ))}
          <span>Busier</span>
        </span>
      </div>
    </div>
  );
}
