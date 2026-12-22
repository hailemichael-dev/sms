import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Eye, Menu, Wrench } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { useNotificationStream } from '../../lib/notifications';
import Badge from '../ui/Badge';
import NotificationBell from './NotificationBell';
import ProfileMenu from './ProfileMenu';
import GlobalSearch from './GlobalSearch';
import Sidebar from './Sidebar';
import CommandPalette from './CommandPalette';
import Breadcrumbs from './Breadcrumbs';

// The app has one fixed column on a wide screen and a drawer on a phone. The header keeps
// the three things that are always wanted within reach: search, notices and the account.
export default function AppShell() {
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('sms.sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useNavigate();

  // One live connection for the whole app: notices float in as they happen, on every page
  // and for every role. The service worker is registered once in main.jsx.
  const status = useQuery({
    queryKey: ['system-status'],
    queryFn: async () => (await api.get('/status')).data,
    refetchInterval: 60_000,
    retry: 0,
    staleTime: 30_000,
  });
  const maintenance = status.data?.maintenance;
  const isAdmin = user?.role === 'ADMIN';

  // Wait for the public status before opening a non-admin stream. Otherwise a tab that
  // was open when maintenance began asks for a ticket it will only be refused for.
  useNotificationStream(Boolean(user) && (isAdmin || (status.isSuccess && !maintenance?.enabled)));

  // A closure signs out everyone except administrators. This is the client half of the
  // server rule: the API already refuses the request, and this sends the browser to the
  // public note instead of leaving a broken page behind.
  useEffect(() => {
    if (!maintenance?.enabled || isAdmin || !user) return;
    navigate('/maintenance', { replace: true, state: { maintenance } });
    void logout();
  }, [maintenance, isAdmin, user, logout, navigate]);

  useEffect(() => {
    const onMaintenance = (event) => {
      if (isAdmin) return;
      navigate('/maintenance', { replace: true, state: { maintenance: event.detail } });
      void logout();
    };
    const onDemoReadOnly = (event) => {
      toast.info(event.detail || 'Read-only demo mode: changes cannot be saved.', {
        id: 'demo-readonly-notice',
      });
    };
    window.addEventListener('sms:maintenance', onMaintenance);
    window.addEventListener('sms:demo-readonly', onDemoReadOnly);
    return () => {
      window.removeEventListener('sms:maintenance', onMaintenance);
      window.removeEventListener('sms:demo-readonly', onDemoReadOnly);
    };
  }, [isAdmin, logout, navigate]);

  const signOut = async () => {
    setOpen(false);
    await logout();
    toast.success('You have been signed out.');
    navigate('/login', { replace: true });
  };

  const close = () => setOpen(false);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        localStorage.setItem('sms.sidebar', next ? 'collapsed' : 'expanded');
      } catch {
        // the preference simply does not persist
      }
      return next;
    });
  };

  return (
    <div className="min-h-screen">
      {/* Wide screens: a column that never moves and never scrolls with the page. */}
      <aside
        className={`fixed inset-y-0 left-0 z-30 hidden border-r border-line bg-white/95 shadow-[10px_0_40px_-36px_rgba(37,99,235,0.6)] backdrop-blur-sm transition-[width] duration-300 lg:block ${
          collapsed ? 'w-20' : 'w-64'
        }`}
      >
        <Sidebar
          role={user?.role}
          user={user}
          onSignOut={signOut}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapsed}
        />
      </aside>

      <div className={`transition-[padding] duration-300 ${collapsed ? 'lg:pl-20' : 'lg:pl-64'}`}>
        <header className="glass-header sticky top-0 z-30">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label="Open menu"
              className="focus-ring rounded-[12px] border border-line bg-white p-2.5 text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:bg-brand-50 hover:text-brand-700 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.history.length > 1) {
                  navigate(-1);
                } else {
                  navigate('/registrar/dashboard');
                }
              }}
              aria-label="Go back"
              title="Go back to previous page"
              className="focus-ring inline-flex items-center gap-1.5 rounded-[11px] border border-line-strong bg-white px-2.5 py-1.5 text-xs font-semibold text-ink-soft shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <GlobalSearch />

            <div className="ml-auto flex items-center gap-2">
              {isAdmin ? <CommandPalette /> : null}
              <NotificationBell />
              <ProfileMenu />
            </div>
          </div>
        </header>

        {user?.isDemo ? (
          <div className="border-b border-amber-200 bg-amber-50">
            <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-4 py-2 text-xs text-amber-900 sm:px-6 lg:px-8">
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 shrink-0 text-amber-700" />
                <span>
                  <strong>READ-ONLY DEMO MODE</strong> · Signed in as demo <strong>{user.role}</strong>. You can explore every page, but saving, editing, and deleting are disabled.
                </span>
              </div>
              <button
                type="button"
                onClick={signOut}
                className="focus-ring rounded-md border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100"
              >
                Exit demo
              </button>
            </div>
          </div>
        ) : null}

        {maintenance?.enabled ? (
          <div className="border-b border-[#ffe2b8] bg-[#fff7ea]">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-2.5 text-xs text-[#8a4b06] sm:px-6">
              <Wrench className="h-4 w-4 shrink-0 text-gold-600" />
              <p className="min-w-0 flex-1">
                <span className="font-semibold">Maintenance mode is on.</span> {maintenance.message}
                {maintenance.until ? ` It is planned to end ${new Date(maintenance.until).toLocaleString()}.` : ''}
              </p>
              {isAdmin ? (
                <NavLink
                  to="/admin/settings"
                  state={{ tab: 'maintenance' }}
                  className="focus-ring rounded-lg bg-white/80 px-2.5 py-1 font-semibold text-[#8a4b06] ring-1 ring-[#ffe2b8] hover:bg-white"
                >
                  Open settings
                </NavLink>
              ) : null}
            </div>
          </div>
        ) : null}

        <main className="mx-auto max-w-[1440px] px-4 py-7 sm:px-6 sm:py-8 lg:px-8">
          <Breadcrumbs />
          <Outlet />
        </main>

        <footer className="mx-auto max-w-[1440px] px-4 pb-10 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <p className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">SMS - PORTAL</Badge>
              <span>All times shown in the Ethiopian calendar, Africa/Addis_Ababa.</span>
            </p>
            <p className="flex items-center gap-2">
              <NavLink to="/privacy" className="transition-colors hover:text-ink">
                Privacy
              </NavLink>
              <span aria-hidden="true">·</span>
              <NavLink to="/terms" className="transition-colors hover:text-ink">
                Terms
              </NavLink>
            </p>
          </div>
        </footer>
      </div>

      {/* Phones: the same column, sliding in over the page. */}
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={close}
            className="absolute inset-0 cursor-default bg-ink/35 backdrop-blur-sm"
          />
          <div className="animate-slide-left border-r border-line bg-white shadow-2xl">
            <Sidebar role={user?.role} user={user} onNavigate={close} onClose={close} onSignOut={signOut} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
