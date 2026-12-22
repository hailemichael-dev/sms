import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

export default function TeacherPageHeader({ eyebrow, title, subtitle, backTo, actions }) {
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
          <p className="flex items-center gap-2 text-xs font-semibold text-muted">
            <span className="tassel-tick" aria-hidden="true" />
            {eyebrow}
          </p>
        ) : null}
        <h1 className="font-display mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[34px]">
          {title}
        </h1>
        {subtitle ? <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-ink-soft">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}
