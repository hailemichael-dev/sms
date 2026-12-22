import { Link, Navigate, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../store/auth';
import { homeFor } from '../lib/roles';
import { formatEthiopian } from '../lib/ethiopianDate';
import { useLiveTimestamp, useNow } from '../lib/useNow';

function countdown(until, now) {
  if (!until) return null;
  const total = Math.max(0, new Date(until).getTime() - now);
  const seconds = Math.floor(total / 1000);
  return {
    done: total <= 0,
    days: Math.floor(seconds / 86400),
    hours: Math.floor((seconds % 86400) / 3600),
    minutes: Math.floor((seconds % 3600) / 60),
    seconds: seconds % 60,
  };
}

function OrbitMark() {
  return (
    <div className="relative flex h-56 w-56 items-center justify-center sm:h-64 sm:w-64">
      <span className="animate-pulse-ring absolute inset-8 rounded-full bg-brand-400/15" />
      <span className="absolute inset-0 rounded-full border border-brand-200" />
      <span className="absolute inset-6 rounded-full border border-dashed border-brand-200" />
      <span className="animate-orbit absolute inset-0">
        <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-brand-500 shadow-[0_0_18px_5px_rgba(59,130,246,.4)]" />
      </span>
      <span className="animate-orbit absolute inset-10" style={{ animationDirection: 'reverse', animationDuration: '14s' }}>
        <span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-amber-400 shadow-[0_0_16px_4px_rgba(251,191,36,.35)]" />
      </span>

      <div className="relative flex h-28 w-28 flex-col items-center justify-center rounded-[2rem] border border-white bg-white/90 shadow-[0_24px_50px_-24px_rgba(37,99,235,0.55)] backdrop-blur-xl">
        <Wrench className="h-9 w-9 text-brand-600" strokeWidth={1.7} />
        <span className="mt-2 text-[10px] font-bold text-ink-soft">Careful work</span>
      </div>
    </div>
  );
}

export default function Maintenance() {
  const location = useLocation();
  const user = useAuth((state) => state.user);
  const now = useNow(1000);
  const fromApp = location.state?.maintenance;

  const status = useQuery({
    queryKey: ['system-status'],
    queryFn: async () => (await api.get('/status')).data,
    refetchInterval: 20_000,
    refetchOnMount: 'always',
    retry: 1,
    staleTime: 10_000,
  });

  // A fresh response wins over the cached status and the state that sent us here. That
  // prevents a stale "maintenance on" hand-off from keeping this page open after the
  // portal has already reopened.
  const freshMaintenance = status.isFetchedAfterMount ? status.data?.maintenance : null;
  const maintenance =
    freshMaintenance ?? (fromApp?.enabled ? fromApp : status.data?.maintenance ?? fromApp ?? null);
  const open = status.data ? !maintenance?.enabled : false;
  const until = maintenance?.until ? new Date(maintenance.until) : null;
  const left = countdown(until, now);
  const checked = useLiveTimestamp(status.dataUpdatedAt);
  const name = status.data?.name || 'College portal';
  const home = user?.role ? homeFor(user.role) : '/login';
  const adminHome = user?.role === 'ADMIN';

  // This screen only exists while the portal is closed. Direct visits, old bookmarks
  // and the automatic reopening all leave it for the person's own workspace.
  if (status.isSuccess && status.isFetchedAfterMount && !status.isFetching && !maintenance?.enabled) {
    const back = location.state?.from;
    return <Navigate to={back && back !== '/maintenance' ? back : home} replace />;
  }

  return (
    <div className="relative min-h-screen overflow-hidden text-ink">
      <svg
        className="pointer-events-none absolute -right-24 -top-24 h-[420px] w-[420px] opacity-70"
        viewBox="0 0 420 420"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="250" cy="180" r="210" fill="#dbeafe" opacity="0.6" />
        <circle cx="120" cy="340" r="130" fill="#ede9fe" opacity="0.5" />
      </svg>

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-5 py-6 sm:px-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-[14px] bg-white p-1 shadow-[0_10px_22px_-14px_rgba(37,99,235,0.5)] ring-1 ring-line">
            <img src="/icon_logo.png" alt="SMS Portal logo" className="h-full w-full object-contain" />
          </span>
          <div>
            <p className="text-sm font-extrabold tracking-tight text-ink">SMS Portal</p>
            <p className="text-[11px] text-muted">College management system</p>
          </div>
        </div>

        <span className="inline-flex items-center gap-2 rounded-full border border-white bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] backdrop-blur">
          <span className={`h-2 w-2 rounded-full ${open ? 'bg-emerald-500' : 'bg-amber-500'} animate-pulse-dot`} />
          {open ? 'Portal is open' : 'Planned maintenance'}
        </span>
      </header>

      <main className="relative z-10 mx-auto grid max-w-6xl gap-12 px-5 pb-14 pt-8 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:items-center lg:gap-8 lg:pb-20 lg:pt-14">
        <section className="animate-rise">
          <div className="inline-flex items-center gap-2 rounded-full border border-brand-100 bg-brand-50 px-3 py-1.5 text-[11px] font-semibold text-brand-700">
            <Wrench className="h-3.5 w-3.5" />
            {open ? 'The doors are open again' : 'A short pause, handled carefully'}
          </div>

          <h1 className="mt-6 max-w-2xl text-[2.65rem] font-extrabold leading-[1.02] tracking-[-0.045em] text-ink text-balance sm:text-6xl lg:text-[4rem]">
            {open ? (
              <>
                Everything is
                <span className="block text-brand-gradient">back in place.</span>
              </>
            ) : (
              <>
                We are making
                <span className="block text-brand-gradient">the portal safer.</span>
              </>
            )}
          </h1>

          <p className="mt-6 max-w-xl text-[15px] leading-7 text-ink-soft sm:text-base">
            {open
              ? 'The college portal is available. Sign in again and pick up where you left off.'
              : maintenance?.message ||
                'The college portal is being updated. We are keeping every record safe and will open the doors as soon as the work is complete.'}
          </p>

          {!open ? (
            <div className="mt-8 max-w-xl rounded-[22px] glass p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="flex items-center gap-2 text-xs font-semibold text-ink-soft">
                    <Clock3 className="h-4 w-4 text-amber-500" />
                    Planned return
                  </p>
                  <p className="mt-1.5 text-lg font-bold text-ink">
                    {until ? formatEthiopian(until, { time: true }) : 'As soon as the work is finished'}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    {until && !left?.done
                      ? 'The portal is set to reopen automatically. This page checks every 20 seconds.'
                      : until
                        ? 'The planned time has passed. The team is finishing the work.'
                        : 'No end time has been announced. This page checks again every 20 seconds.'}
                  </p>
                </div>
                <span className="rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700 ring-1 ring-brand-100">
                  {name}
                </span>
              </div>

              {left && !left.done ? (
                <div className="mt-5 grid grid-cols-4 gap-2">
                  {[
                    ['days', left.days, 'bg-[#eaf2ff] text-[#1d4ed8]'],
                    ['hours', left.hours, 'bg-[#e7fbf0] text-[#12824c]'],
                    ['min', left.minutes, 'bg-[#f2efff] text-[#6d28d9]'],
                    ['sec', left.seconds, 'bg-[#fff5e6] text-[#b45f08]'],
                  ].map(([label, value, tone]) => (
                    <div key={label} className={`rounded-[16px] border border-white px-2 py-3 text-center shadow-[0_1px_2px_rgba(15,23,42,0.03)] ${tone}`}>
                      <p className="tabular text-xl font-extrabold tracking-tight">
                        {String(value).padStart(2, '0')}
                      </p>
                      <p className="mt-0.5 text-[10px] font-semibold opacity-75">{label}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="mt-8 flex max-w-xl items-start gap-3 rounded-[20px] border border-[#c3f1d8] bg-[#ecfdf3] p-4 text-sm text-[#11673e]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <p>You can return to the portal now. Accounts and college records are exactly where you left them.</p>
            </div>
          )}

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {open ? (
              <Link
                to={home}
                className="focus-ring brand-gradient inline-flex items-center gap-2 rounded-[14px] px-5 py-3 text-sm font-bold text-white shadow-[0_14px_28px_-14px_rgba(37,99,235,0.85)] transition hover:brightness-105"
              >
                {user ? 'Return to your workspace' : 'Go to sign in'}
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <Link
                to={adminHome ? '/admin' : '/login?admin=1'}
                className="focus-ring inline-flex items-center gap-2 rounded-[14px] border border-line-strong bg-white px-5 py-3 text-sm font-semibold text-ink shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
              >
                <LockKeyhole className="h-4 w-4 text-brand-600" />
                {adminHome ? 'Return to admin workspace' : 'Administrator sign in'}
              </Link>
            )}

            <button
              type="button"
              onClick={() => status.refetch()}
              disabled={status.isFetching}
              className="focus-ring inline-flex items-center gap-2 rounded-[14px] px-3 py-3 text-sm font-semibold text-ink-soft transition hover:bg-brand-50 hover:text-brand-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${status.isFetching ? 'animate-spin' : ''}`} />
              {status.isFetching ? 'Checking…' : 'Check again'}
            </button>
          </div>

          {status.error ? (
            <p className="mt-4 max-w-xl text-xs text-amber-700">
              {errorMessage(status.error, 'We could not read the portal status just now.')}
            </p>
          ) : null}

          <div className="mt-10 grid max-w-xl gap-3 sm:grid-cols-3">
            {[
              [ShieldCheck, 'Data is untouched', 'Accounts, marks and records stay safe.', 'bg-[#e7fbf0] text-[#16a35d]'],
              [LockKeyhole, 'Sessions are closed', 'Other roles are signed out and must sign in again.', 'bg-[#eaf2ff] text-[#2563eb]'],
              [Clock3, 'No work for you', 'Come back at the planned time.', 'bg-[#fff5e6] text-[#e2830a]'],
            ].map(([Icon, title, body, tone]) => (
              <div key={title} className="glass rounded-[18px] p-3.5">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <p className="mt-2.5 text-xs font-bold text-ink">{title}</p>
                <p className="mt-1 text-[11px] leading-5 text-muted">{body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="animate-fade glass relative flex min-h-[24rem] flex-col items-center justify-center overflow-hidden rounded-[26px] p-6 sm:min-h-[30rem]">
          <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-36 w-full" viewBox="0 0 520 140" preserveAspectRatio="none" fill="none" aria-hidden="true">
            <path d="M0 88 C 90 88 110 40 200 40 C 290 40 320 92 420 92 C 470 92 500 74 520 62 L520 140 L0 140 Z" fill="#bfdbfe" opacity="0.45" />
            <path d="M0 112 C 100 112 140 76 240 76 C 340 76 390 112 520 100 L520 140 L0 140 Z" fill="#c4b5fd" opacity="0.38" />
          </svg>
          <div className="absolute inset-x-8 top-8 flex items-center justify-between text-[10px] font-semibold text-muted">
            <span>Portal pulse</span>
            <span className="flex items-center gap-1.5 text-emerald-600">
              <span className="animate-pulse-dot h-1.5 w-1.5 rounded-full bg-emerald-500" />
              live
            </span>
          </div>

          <OrbitMark />

          <div className="relative mt-4 w-full max-w-xs overflow-hidden rounded-[18px] border border-line bg-white/95 shadow-[0_16px_36px_-26px_rgba(37,99,235,0.55)]">
            <div className="flex items-center justify-between border-b border-line px-4 py-3 text-[11px]">
              <span className="text-muted">Public status</span>
              <span className={open ? 'font-semibold text-emerald-600' : 'font-semibold text-amber-600'}>
                {open ? 'Open' : 'Closed for care'}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-[11px]">
              <span className="text-muted">Accounts</span>
              <span className="font-semibold text-ink">Preserved</span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 text-[11px]">
              <span className="text-muted">Admin recovery</span>
              <span className="font-semibold text-ink">Available</span>
            </div>
          </div>

          <div className="relative mt-5 flex items-center gap-2 text-[10px] text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-500" />
            Updates are logged for the audit trail.
          </div>
        </section>
      </main>

      <footer className="relative z-10 mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 border-t border-line/80 px-5 py-5 text-[11px] text-muted sm:px-8">
        <p>College management system · Addis Ababa</p>
        <p>{checked ? `Status checked ${checked}` : 'Checking the portal status'}</p>
      </footer>
    </div>
  );
}
