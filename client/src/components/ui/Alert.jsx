import { CircleAlert, CircleCheck, Info } from 'lucide-react';

const TONES = {
  danger: { wrap: 'border-[#ffd3d6] bg-[#fff2f2]', icon: 'text-coral', title: 'text-ink', body: 'text-ink-soft', Icon: CircleAlert },
  success: { wrap: 'border-[#c3f1d8] bg-[#ecfdf3]', icon: 'text-teal', title: 'text-ink', body: 'text-ink-soft', Icon: CircleCheck },
  info: { wrap: 'border-brand-100 bg-brand-50/70', icon: 'text-brand-600', title: 'text-ink', body: 'text-ink-soft', Icon: Info },
  warning: { wrap: 'border-[#ffe2b8] bg-[#fff7ea]', icon: 'text-gold-600', title: 'text-ink', body: 'text-[#8a4b06]', Icon: CircleAlert },
};

export default function Alert({ tone = 'danger', title, children, className = '' }) {
  const t = TONES[tone] ?? TONES.danger;
  const Icon = t.Icon;

  return (
    <div className={`animate-fade flex gap-3 rounded-[14px] border px-4 py-3 ${t.wrap} ${className}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon className={`mt-0.5 h-4.5 w-4.5 shrink-0 ${t.icon}`} />
      <div className="text-sm leading-relaxed">
        {title ? <p className={`font-semibold ${t.title}`}>{title}</p> : null}
        {children ? <div className={title ? `mt-0.5 ${t.body}` : t.body}>{children}</div> : null}
      </div>
    </div>
  );
}
