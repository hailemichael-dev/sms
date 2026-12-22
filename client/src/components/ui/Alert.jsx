import { CircleAlert, CircleCheck, Info } from 'lucide-react';

const TONES = {
  danger: { wrap: 'border-[#f0d3cb] bg-[#fbeee9]', icon: 'text-coral', title: 'text-ink', body: 'text-ink-soft', Icon: CircleAlert },
  success: { wrap: 'border-[#cfe5df] bg-[#eaf5f2]', icon: 'text-teal', title: 'text-ink', body: 'text-ink-soft', Icon: CircleCheck },
  info: { wrap: 'border-line bg-paper-2', icon: 'text-brand-600', title: 'text-ink', body: 'text-ink-soft', Icon: Info },
  warning: { wrap: 'border-[#f1e3bc] bg-[#fbf3df]', icon: 'text-gold-600', title: 'text-ink', body: 'text-[#6b5200]', Icon: CircleAlert },
};

export default function Alert({ tone = 'danger', title, children, className = '' }) {
  const t = TONES[tone] ?? TONES.danger;
  const Icon = t.Icon;

  return (
    <div className={`animate-fade flex gap-3 rounded-[12px] border px-4 py-3 ${t.wrap} ${className}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${t.icon}`} />
      <div className="text-sm leading-relaxed">
        {title ? <p className={`font-semibold ${t.title}`}>{title}</p> : null}
        {children ? <div className={title ? `mt-0.5 ${t.body}` : t.body}>{children}</div> : null}
      </div>
    </div>
  );
}
