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

const ROLES = ['Administration', 'Registrar', 'Faculty', 'Finance'];

export default function AuthLayout({ title, subtitle, children, footer }) {
  const reduceMotion = useReducedMotion();

  return (
    <div className="min-h-screen bg-[#ebe6db] p-3 sm:p-5 lg:p-6">
      <div className="mx-auto flex min-h-[calc(100vh-24px)] max-w-[1480px] flex-col overflow-hidden rounded-[26px] border border-white/80 bg-white shadow-[0_36px_90px_-56px_rgba(26,28,33,0.45)] lg:grid lg:min-h-[calc(100vh-48px)] lg:grid-cols-[1.06fr_0.94fr]">
        {/* Showcase panel */}
        <aside className="relative m-2.5 mb-0 flex min-h-[380px] flex-col overflow-hidden rounded-[20px] bg-[#efe9dc] sm:m-3 sm:mb-0 lg:m-3 lg:min-h-0">
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(120% 92% at 50% 16%, #fdfaf3 0%, #f1ebdc 56%, #e8e0cd 100%)',
            }}
          />
          {/* Brand row */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-white/90 bg-white p-1 shadow-sm">
                <img src="/icon_logo.png" alt="School Management System logo" className="h-full w-full object-contain" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold leading-tight text-ink">SMS Portal</p>
                <p className="text-[11px] text-ink-soft">School Management System</p>
              </div>
            </div>
            <span className="hidden rounded-full border border-white/80 bg-white/60 px-3 py-1.5 text-[11px] font-semibold text-ink-soft sm:inline-flex">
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
              <h1 className="font-display mt-2 text-[26px] font-semibold leading-[1.12] tracking-[-0.02em] text-ink sm:text-[32px]">
                A calmer way to run the college.
              </h1>
              <p className="mt-2 text-[12.5px] leading-relaxed text-ink-soft">
                Admissions, records, teaching and finance — held in one quiet workspace.
              </p>
            </div>
            <ul className="mt-4 hidden flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-medium text-ink-soft lg:flex">
              {ROLES.map((role, index) => (
                <li key={role} className="flex items-center gap-3">
                  {index > 0 ? <span className="h-1 w-1 rounded-full bg-ink/25" aria-hidden="true" /> : null}
                  {role}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Form panel */}
        <div className="flex flex-col justify-center px-5 py-9 sm:px-10 lg:px-12 xl:px-20">
          <div className="mx-auto w-full max-w-[400px]">
            <div className="mb-7">
              <h2 className="font-display text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-ink sm:text-[38px]">
                {title}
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
                <Link to="/privacy" className="transition-colors hover:text-ink">
                  Privacy
                </Link>
                <Link to="/terms" className="transition-colors hover:text-ink">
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
