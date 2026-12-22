import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bell, BellRing, CheckCheck, KeyRound, LogIn, MailCheck, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../store/auth';
import { useNotifications, useUnread } from '../../lib/notifications';
import { timeAgo } from '../../lib/ethiopianDate';

const ICONS = {
  login: LogIn,
  user_login: ShieldCheck,
  email_verified: MailCheck,
  user_verified: MailCheck,
  password_changed: KeyRound,
  user_password_changed: KeyRound,
};

const iconFor = (type) => ICONS[type] ?? Bell;

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const status = useAuth((s) => s.status);
  const ready = status === 'ready';

  const unread = useUnread({ enabled: ready });
  const latest = useNotifications({ limit: 5, enabled: ready });
  const rows = latest.data?.notifications ?? [];
  const count = unread.data?.unread ?? 0;

  const markAll = useMutation({
    mutationFn: () => api.post('/notifications/read-all'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
    onError: (err) => toast.error(errorMessage(err, 'We could not update your notifications.')),
  });

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
        title="Notifications"
        className="focus-ring relative rounded-full p-2.5 text-ink-soft transition-colors hover:bg-brand-50 hover:text-brand-700"
      >
        {count ? <BellRing className="h-4.5 w-4.5 animate-pop" /> : <Bell className="h-4.5 w-4.5" />}
        {count ? (
          <span className="tabular absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-coral px-1 font-mono text-[10px] font-semibold leading-none text-white ring-2 ring-white">
            {count > 9 ? '9+' : count}
          </span>
        ) : null}
      </button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="animate-rise absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-[20px] border border-line bg-white shadow-[0_30px_70px_-30px_rgba(15,23,42,0.45)]">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <p className="text-sm font-semibold text-ink">
                Notifications {count ? <span className="tabular font-mono text-xs text-brand-600">({count})</span> : null}
              </p>
              {count ? (
                <button
                  type="button"
                  onClick={() => markAll.mutate()}
                  disabled={markAll.isPending}
                  className="focus-ring inline-flex items-center gap-1 rounded-lg text-xs font-semibold text-brand-600 hover:text-brand-700 disabled:opacity-50"
                >
                  <CheckCheck className="h-3.5 w-3.5" />
                  Mark all read
                </button>
              ) : null}
            </div>

            {latest.isLoading ? (
              <p className="px-4 py-8 text-center text-sm text-muted">Loading…</p>
            ) : rows.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-muted">Nothing yet. You are all caught up.</p>
            ) : (
              <ul className="max-h-80 divide-y divide-line/70 overflow-y-auto">
                {rows.map((item) => {
                  const Icon = iconFor(item.type);
                  return (
                    <li key={item.id}>
                      <Link
                        to={item.meta?.url || '/notifications'}
                        onClick={() => setOpen(false)}
                        className={`flex gap-3 px-4 py-3 transition-colors hover:bg-paper-2 ${item.readAt ? '' : 'bg-brand-50/60'}`}
                      >
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-violet-50 text-violet-600 ring-1 ring-violet-100">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold leading-snug text-ink">{item.title}</p>
                          {item.body ? <p className="mt-0.5 truncate text-xs text-muted">{item.body}</p> : null}
                          <p className="mt-0.5 text-[11px] text-muted">{timeAgo(item.createdAt)}</p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}

            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="focus-ring flex items-center justify-center gap-1.5 border-t border-line bg-paper-2 px-4 py-3 text-sm font-semibold text-brand-600 transition-colors hover:bg-brand-50"
            >
              See all notifications
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </>
      ) : null}
    </div>
  );
}
