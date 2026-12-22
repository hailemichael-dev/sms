import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { TONES } from '../../lib/tones';

// The last word of a multi-word title picks up the blue-to-indigo gradient accent,
// echoing the reference "Records overview" heading.
function splitTitle(title) {
  if (typeof title !== 'string') return [title, null];
  const idx = title.lastIndexOf(' ');
  if (idx === -1) return [title, null];
  return [title.slice(0, idx + 1), title.slice(idx + 1)];
}

export default function PageHeader({ eyebrow, title, subtitle, backTo, actions, icon: Icon, tone = 'brand' }) {
  const [head, accent] = splitTitle(title);
  const t = TONES[tone] ?? TONES.brand;

  return (
    <header className="animate-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {backTo ? (
          <Link
            to={backTo}
            className="focus-ring mb-2 inline-flex items-center gap-1.5 rounded-lg text-xs font-semibold text-muted transition-colors hover:text-brand-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
        ) : null}
        {eyebrow ? (
          <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
            <span className="tassel-tick" aria-hidden="true" />
            {eyebrow}
          </p>
        ) : null}
        <div className="mt-1.5 flex items-center gap-3">
          {Icon ? (
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-[16px] ${t.tile}`}>
              <Icon className="h-6 w-6" />
            </div>
          ) : null}
          <div>
            <h1 className="font-display text-[29px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[36px]">
              {head}
              {accent ? <span className="text-brand-gradient">{accent}</span> : null}
            </h1>
            {subtitle ? (
              <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-ink-soft">{subtitle}</p>
            ) : null}
          </div>
        </div>
      </div>
      {actions ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
      ) : null}
    </header>
  );
}
