import { Suspense, lazy } from 'react';
import { Link } from 'react-router-dom';
import { useReducedMotion } from '../../lib/useReducedMotion';

const StudentScene = lazy(() => import('../auth/StudentScene'));

function SceneFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-44 w-44 rounded-full border border-white/70 bg-white/45" />
    </div>
  );
}

const ROLES = [
  { label: 'Administration', color: '#2563eb' },
  { label: 'Registrar', color: '#16a35d' },
  { label: 'Faculty', color: '#8b5cf6' },
  { label: 'Finance', color: '#f59e0b' },
];

function PanelDecor() {
  return (
    <svg
      className="pointer-events-none absolute inset-0 h-full w-full"
      viewBox="0 0 720 800"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <circle cx="620" cy="120" r="150" fill="#c7dbff" opacity="0.5" />
      <circle cx="92" cy="190" r="90" fill="#ddd6fe" opacity="0.45" />
      <circle cx="640" cy="430" r="70" fill="#fde68a" opacity="0.4" />
      <path d="M0 610 C 140 610 160 520 280 520 C 400 520 420 600 540 600 C 630 600 670 560 720 540 L720 800 L0 800 Z" fill="#bfdbfe" opacity="0.55" />
      <path d="M0 690 C 150 690 190 620 320 620 C 450 620 500 700 620 700 C 670 700 700 680 720 670 L720 800 L0 800 Z" fill="#c4b5fd" opacity="0.45" />
    </svg>
  );
}

function splitTitle(title) {
  if (typeof title !== 'string') return [title, null];
  const idx = title.lastIndexOf(' ');
  if (idx === -1) return [title, null];
  return [title.slice(0, idx + 1), title.slice(idx + 1)];
}

export default function AuthLayout({ title, subtitle, children, footer }) {
  const reduceMotion = useReducedMotion();
  const [head, accent] = splitTitle(title);

  return (
    <div className="min-h-screen p-3 sm:p-5 lg:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-24px)] max-w-[1480px] flex-col overflow-hidden rounded-[30px] border border-white/80 bg-white shadow-[0_40px_100px_-52px_rgba(37,99,235,0.5)] lg:grid lg:min-h-[calc(100vh-48px)] lg:grid-cols-[1.06fr_0.94fr]">
        {/* Showcase panel */}
        <aside
          className="relative m-2.5 mb-0 flex min-h-[380px] flex-col overflow-hidden rounded-[24px] sm:m-3 sm:mb-0 lg:m-3 lg:min-h-0"
          style={{
            background:
              'linear-gradient(158deg, #edf4ff 0%, #e7edff 44%, #f2edff 100%)',
          }}
        >
          <PanelDecor />
          {/* Brand row */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-white p-1 shadow-[0_10px_24px_-14px_rgba(37,99,235,0.6)] ring-1 ring-white">
                <img src="/icon_logo.png" alt="School Management System logo" className="h-full w-full object-contain" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] font-extrabold leading-tight text-ink">SMS Portal</p>
                <p className="text-[11px] text-ink-soft">School Management System</p>
              </div>
            </div>
            <span className="hidden items-center gap-1.5 rounded-full border border-white/90 bg-white/75 px-3 py-1.5 text-[11px] font-semibold text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#1fbf6e]" aria-hidden="true" />
              Official portal
            </span>
          </div>

          {/* 3D student scene */}
          <div className="relative z-0 min-h-[240px] flex-1 lg:min-h-0">
            <div className="absolute inset-0">
              <Suspense fallback={<SceneFallback />}>
                <StudentScene reduceMotion={reduceMotion} />
              </Suspense>
            </div>
          </div>

          {/* Copy block */}
          <div className="relative z-10 px-5 pb-6 pt-2 sm:px-7 sm:pb-7">
            <div className="max-w-md">
              <p className="flex items-center gap-2 text-[11px] font-semibold text-ink-soft">
                <span className="tassel-tick" aria-hidden="true" />
                The registrar&rsquo;s office, in one place
              </p>
              <h1 className="font-display mt-2 text-[26px] font-extrabold leading-[1.12] tracking-[-0.03em] text-ink sm:text-[32px]">
                A calmer way to run the <span className="text-brand-gradient">college.</span>
              </h1>
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
                Admissions, records, teaching and finance — held in one bright workspace.
              </p>
            </div>
            <ul className="mt-4 hidden flex-wrap items-center gap-2 text-[11px] font-semibold text-ink-soft lg:flex">
              {ROLES.map((role) => (
                <li
                  key={role.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/90 bg-white/70 px-2.5 py-1 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: role.color }} aria-hidden="true" />
                  {role.label}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Form panel */}
        <div className="flex flex-col justify-center px-5 py-9 sm:px-10 lg:px-12 xl:px-20">
          <div className="mx-auto w-full max-w-[400px]">
            <div className="mb-7">
              <h2 className="font-display text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[38px]">
                {head}
                {accent ? <span className="text-brand-gradient">{accent}</span> : null}
              </h2>
              {subtitle ? <p className="mt-2 text-sm leading-relaxed text-ink-soft">{subtitle}</p> : null}
            </div>

            <main>{children}</main>

            {footer ? (
              <div className="mt-7 border-t border-line pt-5 text-sm text-ink-soft">{footer}</div>
            ) : null}

            <div className="mt-7 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-line/70 pt-4 text-[11px] text-muted">
              <span>© {new Date().getFullYear()} School Management System</span>
              <div className="flex items-center gap-3">
                <Link to="/privacy" className="transition-colors hover:text-brand-700">
                  Privacy
                </Link>
                <Link to="/terms" className="transition-colors hover:text-brand-700">
                  Terms
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
