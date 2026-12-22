// Shared pastel icon-tile tones for the bright dashboard language: blue, green,
// violet, amber, sky, rose and teal. Every tile uses the same tint + ink pairing.
export const TONES = {
  brand: {
    tile: 'bg-[#eaf2ff] text-[#2563eb]',
    soft: 'bg-[#f2f7ff]',
    dot: 'bg-[#3b82f6]',
    hex: '#2563eb',
    waveA: '#60a5fa',
    waveB: '#bfdbfe',
  },
  green: {
    tile: 'bg-[#e7fbf0] text-[#16a35d]',
    soft: 'bg-[#f1fdf6]',
    dot: 'bg-[#1fbf6e]',
    hex: '#16a35d',
    waveA: '#4ade80',
    waveB: '#bbf7d0',
  },
  violet: {
    tile: 'bg-[#f2efff] text-[#7c3aed]',
    soft: 'bg-[#f7f5ff]',
    dot: 'bg-[#8b5cf6]',
    hex: '#8b5cf6',
    waveA: '#a78bfa',
    waveB: '#ddd6fe',
  },
  amber: {
    tile: 'bg-[#fff5e6] text-[#e2830a]',
    soft: 'bg-[#fffaf1]',
    dot: 'bg-[#f59e0b]',
    hex: '#f59e0b',
    waveA: '#fbbf24',
    waveB: '#fde68a',
  },
  sky: {
    tile: 'bg-[#e9f7ff] text-[#0ea5e9]',
    soft: 'bg-[#f2fbff]',
    dot: 'bg-[#0ea5e9]',
    hex: '#0ea5e9',
    waveA: '#38bdf8',
    waveB: '#bae6fd',
  },
  rose: {
    tile: 'bg-[#ffeff2] text-[#f43f5e]',
    soft: 'bg-[#fff5f6]',
    dot: 'bg-[#f43f5e]',
    hex: '#f43f5e',
    waveA: '#fb7185',
    waveB: '#fecdd3',
  },
  teal: {
    tile: 'bg-[#e6faf7] text-[#0e9488]',
    soft: 'bg-[#f0fdfa]',
    dot: 'bg-[#14b8a6]',
    hex: '#0e9488',
    waveA: '#2dd4bf',
    waveB: '#99f6e4',
  },
  slate: {
    tile: 'bg-[#eef3fb] text-[#64748b]',
    soft: 'bg-[#f6f8fd]',
    dot: 'bg-[#94a3b8]',
    hex: '#64748b',
    waveA: '#cbd5e1',
    waveB: '#e2e8f0',
  },
};

export const TONE_CYCLE = ['brand', 'green', 'violet', 'amber', 'sky', 'rose'];

// Legacy StatCard tone names mapped onto the new palette.
export const TONE_ALIAS = {
  indigo: 'brand',
  emerald: 'green',
  sky: 'sky',
  amber: 'amber',
  rose: 'rose',
  violet: 'violet',
  slate: 'slate',
  teal: 'teal',
  green: 'green',
  brand: 'brand',
};

export function toneFor(seed = '') {
  const text = String(seed);
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return TONE_CYCLE[hash % TONE_CYCLE.length];
}

// Colored icon hues for sidebar navigation rows.
export const NAV_HUES = ['#2563eb', '#16a35d', '#8b5cf6', '#f59e0b', '#0ea5e9', '#f43f5e', '#0e9488', '#6366f1'];
