const TONES = {
  neutral: 'bg-paper-2 text-ink-soft ring-line',
  brand: 'bg-brand-50 text-brand-700 ring-brand-100',
  success: 'bg-[#eaf5f1] text-teal ring-[#d3e9e2]',
  warning: 'bg-[#fbf3df] text-[#8a6200] ring-[#f1e3bc]',
  danger: 'bg-[#fbece7] text-coral ring-[#f3d6cc]',
};

export default function Badge({ tone = 'neutral', children, className = '' }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

const ROLE_TONES = { ADMIN: 'brand', REGISTRAR: 'success', TEACHER: 'neutral', ACCOUNTANT: 'warning' };

export function RoleBadge({ role }) {
  return <Badge tone={ROLE_TONES[role] ?? 'neutral'}>{role ? role.charAt(0) + role.slice(1).toLowerCase() : 'Unknown'}</Badge>;
}
