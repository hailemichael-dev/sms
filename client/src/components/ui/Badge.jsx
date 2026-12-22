const TONES = {
  neutral: 'bg-paper-2 text-ink-soft ring-line',
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  success: 'bg-[#e7fbf0] text-[#12824c] ring-[#c3f1d8]',
  warning: 'bg-[#fff5e6] text-[#b45f08] ring-[#ffe2b8]',
  danger: 'bg-[#fff0f1] text-[#d92d38] ring-[#ffd3d6]',
  violet: 'bg-[#f3efff] text-[#6d28d9] ring-[#e4dcff]',
  sky: 'bg-[#e9f7ff] text-[#0369a1] ring-[#c9ecff]',
};

export default function Badge({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${TONES[tone] ?? TONES.neutral} ${className}`}>
      {children}
    </span>
  );
}

const ROLE_TONES = { ADMIN: 'brand', REGISTRAR: 'success', TEACHER: 'violet', ACCOUNTANT: 'warning' };

export function RoleBadge({ role }) {
  return <Badge tone={ROLE_TONES[role] ?? 'neutral'}>{role ? role.charAt(0) + role.slice(1).toLowerCase() : 'Unknown'}</Badge>;
}
