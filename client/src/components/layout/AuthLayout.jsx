import { Link } from 'react-router-dom';
import { BookOpenCheck, LockKeyhole, ShieldCheck } from 'lucide-react';

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: 'Protected Sessions',
    desc: 'Every account is limited to 2 active devices with automatic 24-hour inactivity sign-out.',
  },
  {
    icon: LockKeyhole,
    title: 'Verified Access',
    desc: 'Password reset, email verification, and device checks keep academic records secure.',
  },
  {
    icon: BookOpenCheck,
    title: 'One Academic Workspace',
    desc: 'Unified portal for administration, faculty, registrar, finance, and student examinations.',
  },
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="min-h-screen bg-[#f4f6fa] lg:grid lg:grid-cols-[minmax(420px,46%)_1fr]">
      {/* Left Institutional Showcase Panel (Solid Deep Collegiate Navy — Zero Gradients) */}
      <aside className="flex flex-col justify-between bg-[#0b1f4b] px-6 py-6 text-white lg:min-h-screen lg:px-12 lg:py-12 xl:px-16">
        <div className="flex items-center gap-3.5">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-white p-1">
            <img src="/icon_logo.png" alt="School Management System logo" className="h-full w-full object-contain" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight text-white">School Management System</p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#f5b301]">
              Official SMS Portal
            </p>
          </div>
        </div>

        <div className="mt-8 hidden max-w-md lg:block">
          <div className="mb-6 h-1 w-14 rounded-full bg-[#f5b301]" />
          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
            Academic operations, built for clarity.
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-slate-300">
            Sign in with your verified institutional Gmail address to manage courses, assessments, online examinations, records, and finance.
          </p>

          <div className="mt-10 space-y-5">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3.5">
                  <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#122a63] text-[#f5b301]">
                    <Icon className="h-4.5 w-4.5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-300">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-8 hidden items-center justify-between border-t border-white/10 pt-5 text-xs text-slate-400 lg:flex">
          <span>© {new Date().getFullYear()} School Management System</span>
          <div className="flex items-center gap-4">
            <Link to="/privacy" className="transition hover:text-white">
              Privacy
            </Link>
            <Link to="/terms" className="transition hover:text-white">
              Terms
            </Link>
          </div>
        </div>
      </aside>

      {/* Right Clean Form Panel */}
      <div className="flex min-h-[calc(100vh-96px)] flex-col items-center justify-center bg-white px-5 py-10 sm:px-10 lg:min-h-screen lg:px-14">
        <div className="w-full max-w-md">
          <div className="mb-7">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-[28px]">{title}</h2>
            {subtitle ? <p className="mt-2 text-sm leading-relaxed text-slate-500">{subtitle}</p> : null}
          </div>

          <main>{children}</main>

          {footer ? (
            <div className="mt-7 border-t border-slate-200 pt-5 text-sm text-slate-600">{footer}</div>
          ) : null}

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 border-t border-slate-100 pt-5 text-xs text-slate-400 lg:hidden">
            <Link to="/privacy" className="hover:text-slate-700">
              Privacy Policy
            </Link>
            <span aria-hidden="true">·</span>
            <Link to="/terms" className="hover:text-slate-700">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
