export const C = {
  cobalt: '#1B49C8',
  cobaltMid: '#3F6BE0',
  cobaltLight: '#7E9CF0',
  cobaltSoft: '#C9D7FB',
  gold: '#D99A00',
  goldLight: '#EBC25C',
  goldSoft: '#F5E3B5',
  teal: '#0E7C72',
  tealLight: '#5FAEA5',
  tealSoft: '#CDE6E1',
  coral: '#C8553D',
  coralLight: '#E09A89',
  coralSoft: '#F3DCD5',
  plum: '#6B4EA8',
  plumLight: '#A18ACB',
  plumSoft: '#E1D8F0',
  ink: '#1A1C21',
  inkSoft: '#4C5059',
  muted: '#7C7F87',
  line: '#E6E1D6',
  grid: '#EDE9DF',
  stone: '#C9C2B4',
  stoneLight: '#DED8CA',
  paper: '#FAF8F3',
  white: '#FFFFFF',
};

export const SERIES = [C.cobalt, C.teal, C.gold, C.coral, C.plum, C.cobaltLight, C.stone];

// Shared Recharts styling tokens.
export const axisTick = { fontSize: 11, fill: C.muted, fontFamily: 'Manrope, sans-serif' };
export const axisLine = { stroke: C.line };
export const gridStroke = C.grid;
export const tooltipCursor = { fill: 'rgba(27, 73, 200, 0.05)' };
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
  const h = String(hex || '#1B49C8').replace('#', '');
  const full = h.length === 3 ? h.split('').map((x) => x + x).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? C.ink : '#FFFFFF';
};
