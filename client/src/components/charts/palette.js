export const C = {
  cobalt: '#2563EB',
  cobaltMid: '#3B82F6',
  cobaltLight: '#60A5FA',
  cobaltSoft: '#BFDBFE',
  gold: '#F59E0B',
  goldLight: '#FBBF24',
  goldSoft: '#FDE68A',
  teal: '#10B981',
  tealLight: '#34D399',
  tealSoft: '#A7F3D0',
  coral: '#F43F5E',
  coralLight: '#FB7185',
  coralSoft: '#FECDD3',
  plum: '#8B5CF6',
  plumLight: '#A78BFA',
  plumSoft: '#DDD6FE',
  cyan: '#06B6D4',
  sky: '#0EA5E9',
  pink: '#EC4899',
  indigo: '#6366F1',
  orange: '#F97316',
  lime: '#84CC16',
  ink: '#0F172A',
  inkSoft: '#475569',
  muted: '#7C8AA5',
  line: '#E6ECF8',
  grid: '#EEF2FB',
  stone: '#CBD5E1',
  stoneLight: '#E2E8F0',
  paper: '#F3F6FD',
  white: '#FFFFFF',
};

export const SERIES = [C.cobalt, C.cyan, C.teal, C.plum, C.gold, C.coral, C.pink, C.indigo];

// Shared Recharts styling tokens.
export const axisTick = { fontSize: 11, fill: C.muted, fontFamily: '"Plus Jakarta Sans", sans-serif' };
export const axisLine = { stroke: C.line };
export const gridStroke = C.grid;
export const tooltipCursor = { fill: 'rgba(37, 99, 235, 0.06)' };
export const tooltipCursorLine = { stroke: C.line, strokeWidth: 1 };

export const compact = (value) => {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(Math.abs(n) >= 10_000 ? 0 : 1)}k`;
  return `${Math.round(n)}`;
};

export const etb = (value, digits = 0) =>
  `${(Number(value) || 0).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })} ETB`;

export const etbCompact = (value) => {
  const n = Number(value) || 0;
  const trim = (text) => text.replace(/\.0$/, '');
  if (Math.abs(n) >= 1_000_000) return `${trim((n / 1_000_000).toFixed(1))}M`;
  if (Math.abs(n) >= 1_000) return `${trim((n / 1_000).toFixed(n >= 100_000 ? 0 : 1))}k`;
  return `${Math.round(n)}`;
};

export const niceMax = (value, steps = 4) => {
  const n = Number(value) || 0;
  if (n <= 0) return steps;
  const rough = n / steps;
  const mag = 10 ** Math.floor(Math.log10(rough));
  const norm = rough / mag;
  const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return step * mag * steps;
};

// Contrast-aware text colour for a filled shape.
export const inkOn = (hex) => {
  const h = String(hex || '#2563EB').replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? C.ink : '#FFFFFF';
};
