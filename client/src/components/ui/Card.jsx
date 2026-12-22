import { TONES, toneFor } from '../../lib/tones';

export default function Card({ children, className = '', ...rest }) {
  return (
    <section className={`glass rounded-[22px] ${className}`} {...rest}>
      {children}
    </section>
  );
}

export function CardHeader({ title, subtitle, icon: Icon, action, kicker, tone }) {
  const t = TONES[tone ?? toneFor(title)] ?? TONES.brand;
  return (
    <header className="flex items-start justify-between gap-4 border-b border-line/80 px-5 py-4 sm:px-6">
      <div className="flex min-w-0 items-start gap-3">
        {Icon ? (
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${t.tile}`}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
        ) : null}
        <div className="min-w-0">
          {kicker ? <p className="mb-0.5 text-[11px] font-semibold text-muted">{kicker}</p> : null}
          <h2 className="flex items-center gap-2 text-[15.5px] font-bold leading-snug tracking-[-0.015em] text-ink">
            {!Icon ? <span className="tassel-tick" aria-hidden="true" /> : null}
            <span className="truncate">{title}</span>
          </h2>
          {subtitle ? <p className="mt-0.5 text-[12.5px] leading-relaxed text-muted">{subtitle}</p> : null}
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </header>
  );
}

export function CardBody({ children, className = '' }) {
  return <div className={`px-5 py-5 sm:px-6 ${className}`}>{children}</div>;
}
