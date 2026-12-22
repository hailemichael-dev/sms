import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowRight,
  CircleAlert,
  Clock3,
  Fingerprint,
  LogIn,
  MonitorSmartphone,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Users,
  KeyRound,
  UserRound,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { api } from '../lib/api';
import { formatEthiopian, formatEthiopianShort, timeAgo } from '../lib/ethiopianDate';
import { humanizeAction, number, roleLabel } from '../lib/format';
import { useNow } from '../lib/useNow';
import { useReducedMotion } from '../lib/useReducedMotion';
import Card, { CardBody, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import LiveStamp from '../components/ui/LiveStamp';
import StatCard from '../components/ui/StatCard';
import { Skeleton, SkeletonStats } from '../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../components/ui/StatePanel';
import {
  C,
  ChartCard,
  ChartEmpty,
  ChartSkeleton,
  ChartTooltip,
  DonutChart,
  StackedBar,
  HorizontalBars,
  RadialGauge,
  PolarFan,
  ActivityHeatmap,
  LegendRows,
  axisTick,
  gridStroke,
  tooltipCursorLine,
} from '../components/charts';

const ROLE_COLORS = {
  TEACHER: C.cobalt,
  REGISTRAR: C.teal,
  ACCOUNTANT: C.plum,
  ADMIN: C.gold,
};

const MODULE_LABEL = {
  auth: 'Sign-ins & security',
  admin: 'Administration',
  user: 'My account',
  export: 'Exports',
  notification: 'Notices',
  system: 'System',
  finance: 'Finance',
  registrar: 'Registrar',
  teacher: 'Teaching',
};

const DEVICE_LABEL = { desktop: 'Desktop', mobile: 'Phone', tablet: 'Tablet', unknown: 'Other' };
const DEVICE_COLORS = { desktop: C.cobalt, mobile: C.teal, tablet: C.gold, unknown: C.stone };

const CATEGORY_ICON = {
  signin: LogIn,
  security: ShieldCheck,
  admin: KeyRound,
  account: UserRound,
  export: ScrollText,
  other: Activity,
};

const QUICK_ACTIONS = [
  { to: '/admin/users', label: 'Manage people', note: 'Create accounts and control access', icon: Users, tile: 'bg-[#eaf2ff] text-[#2563eb]' },
  { to: '/admin/sessions', label: 'Live sessions', note: 'Every device that is signed in', icon: Fingerprint, tile: 'bg-[#e7fbf0] text-[#16a35d]' },
  { to: '/admin/audit-logs', label: 'Audit trail', note: 'Every action, attempt and change', icon: ScrollText, tile: 'bg-[#fff5e6] text-[#e2830a]' },
];

const CATEGORY_TONE = {
  signin: 'bg-[#e7fbf0] text-[#16a35d]',
  security: 'bg-[#eaf2ff] text-[#2563eb]',
  admin: 'bg-[#f2efff] text-[#7c3aed]',
  account: 'bg-[#e9f7ff] text-[#0ea5e9]',
  export: 'bg-[#fff5e6] text-[#e2830a]',
  other: 'bg-[#eef3fb] text-[#64748b]',
};

// Kept in its own component so the one-second clock never re-renders the charts.
function EthiopianClock() {
  const now = useNow(15_000);
  return (
    <span className="inline-flex items-center gap-1.5 font-medium">
      <Clock3 className="h-3.5 w-3.5" />
      {formatEthiopian(now, { time: true })}
    </span>
  );
}

function RangePicker({ days, onChange }) {
  return (
    <div className="flex rounded-[10px] border border-line bg-paper-2 p-0.5">
      {[7, 14, 30].map((value) => (
        <button
          key={value}
          type="button"
          onClick={() => onChange(value)}
          className={`focus-ring rounded-[8px] px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors ${
            days === value ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'
          }`}
        >
          {value} days
        </button>
      ))}
    </div>
  );
}

function RecentActivity({ rows = [] }) {
  if (!rows.length) {
    return <EmptyState title="No activity yet" message="Sign-ins and account changes will appear here." icon={Activity} />;
  }
  return (
    <div className="space-y-0.5">
      {rows.slice(0, 7).map((row) => {
        const Icon = CATEGORY_ICON[row.category] ?? CATEGORY_ICON.other;
        return (
          <div key={row.id} className="flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-paper">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${CATEGORY_TONE[row.category] ?? CATEGORY_TONE.other}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-ink">{humanizeAction(row.action)}</p>
              <p className="truncate text-[11.5px] text-muted">
                {row.actor?.name || row.actor?.email || 'System'}
                {row.status === 'fail' ? ' · failed' : ''}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className="text-[11px] text-muted">{timeAgo(row.createdAt)}</span>
              <span
                className={`h-1.5 w-1.5 rounded-full ${row.status === 'fail' ? 'bg-coral' : 'bg-teal'}`}
                aria-hidden="true"
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export default function AdminDashboard() {
  const [days, setDays] = useState(14);
  const reduceMotion = useReducedMotion();

  const overview = useQuery({
    queryKey: ['admin-overview', days],
    queryFn: async () => (await api.get('/admin/overview', { params: { days } })).data,
    refetchInterval: 30_000,
  });

  const data = overview.data;
  const staff = data?.staff;
  const sessions = data?.sessions;
  const signins = data?.signins;
  const activity = data?.activity;

  const daily = useMemo(() => {
    const rows = activity?.daily ?? [];
    const windowSize = days <= 7 ? 3 : 7;
    return rows.map((row, i) => {
      const start = Math.max(0, i - windowSize + 1);
      const slice = rows.slice(start, i + 1);
      const avg = slice.reduce((sum, item) => sum + (item.total || 0), 0) / Math.max(1, slice.length);
      return { ...row, avg: Math.round(avg * 10) / 10 };
    });
  }, [activity?.daily, days]);

  const hasDaily = daily.some((day) => day.total > 0);
  const avgWindow = days <= 7 ? 3 : 7;
  const busiestDay = daily.reduce((best, row) => (row.total > (best?.total ?? -1) ? row : best), null);

  if (overview.isError && !data) {
    return (
      <Card>
        <ErrorState message="The dashboard could not be loaded. Check the connection and try again." onRetry={() => overview.refetch()} />
      </Card>
    );
  }

  const roleData = (staff?.roles ?? [])
    .filter((row) => row.total > 0)
    .map((row) => ({
      label: roleLabel(row.role),
      value: row.total,
      color: ROLE_COLORS[row.role] ?? C.cobalt,
    }));
  const roleTotal = roleData.reduce((s, r) => s + r.value, 0);

  const moduleData = (activity?.modules ?? []).slice(0, 6).map((row) => ({
    label: MODULE_LABEL[row.key] ?? row.key,
    value: row.count,
  }));

  const deviceData = (sessions?.devices ?? [])
    .filter((d) => d.count > 0)
    .map((d) => ({
      label: DEVICE_LABEL[d.type] ?? d.type,
      value: d.count,
      color: DEVICE_COLORS[d.type] ?? C.cobalt,
    }));

  const statusSegments = staff
    ? [
        { label: 'Active', value: staff.active, color: C.cobalt },
        { label: 'Pending setup', value: staff.pending, color: C.gold },
        { label: 'Disabled', value: staff.disabled, color: C.stone },
      ]
    : [];
  const statusTotal = statusSegments.reduce((s, x) => s + x.value, 0);
  const onlinePct = sessions?.active ? Math.round((sessions.online / sessions.active) * 100) : 0;

  return (
    <div className="space-y-6">
      <header className="animate-rise flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted">
            <span className="tassel-tick" aria-hidden="true" />
            Administration
            <span className="text-line-strong">·</span>
            <EthiopianClock />
            <LiveStamp updatedAt={overview.dataUpdatedAt} label="Live" />
          </p>
          <h1 className="font-display mt-1.5 text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[36px]">
            Operations <span className="text-brand-gradient">overview</span>
          </h1>
          <p className="mt-1.5 max-w-2xl text-[13.5px] leading-relaxed text-ink-soft">
            Accounts, sessions and security activity across the college. Figures come straight from live records and refresh every 30 seconds.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RangePicker days={days} onChange={setDays} />
          <Button variant="secondary" size="sm" onClick={() => overview.refetch()} loading={overview.isFetching}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        </div>
      </header>

      {overview.isLoading || !data ? (
        <>
          <SkeletonStats />
          <div className="grid gap-5 lg:grid-cols-12">
            <Card className="p-6 lg:col-span-8">
              <Skeleton className="h-5 w-44" />
              <ChartSkeleton height={280} />
            </Card>
            <Card className="p-6 lg:col-span-4">
              <Skeleton className="h-5 w-32" />
              <ChartSkeleton height={280} />
            </Card>
          </div>
        </>
      ) : (
        <>
          {/* Stats — numbers only */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              icon={Users}
              label="Staff accounts"
              value={number(staff.total)}
              hint={`${number(staff.active)} active · ${number(staff.pending)} awaiting setup`}
              tone="indigo"
            />
            <StatCard
              icon={MonitorSmartphone}
              label="Online now"
              value={number(sessions.online)}
              hint={`${number(sessions.signedIn)} people signed in · ${number(sessions.active)} live sessions`}
              tone="emerald"
            />
            <StatCard
              icon={ShieldCheck}
              label={`Sign-in success · ${days} days`}
              value={signins.rate === null ? '—' : `${signins.rate}%`}
              hint={`${number(signins.success)} successful · ${number(signins.failed)} failed`}
              tone="amber"
            />
            <StatCard
              icon={CircleAlert}
              label={`Failed actions · ${days} days`}
              value={number(activity.failed)}
              hint={`${number(staff.locked)} locked · ${number(sessions.terminated)} sessions ended`}
              tone="rose"
            />
          </section>

          {/* Row A: hero activity + team mix */}
          <section className="grid gap-5 lg:grid-cols-12">
            <ChartCard
              className="lg:col-span-12 xl:col-span-8"
              title="Platform activity"
              subtitle={`Successful and failed actions recorded each day over the last ${days} days.`}
              icon={Activity}
              action={
                <div className="hidden items-center gap-3 text-[11px] font-medium text-muted sm:flex">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.cobalt }} />
                    Successful
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.coral }} />
                    Failed
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: C.gold }} />
                    {avgWindow}-day average
                  </span>
                </div>
              }
              bodyClassName="pt-4"
            >
              {hasDaily ? (
                <div className="h-[290px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={daily} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={2}>
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis
                        dataKey="date"
                        tickFormatter={(value) => formatEthiopianShort(new Date(`${value}T12:00:00+03:00`))}
                        tick={axisTick}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={26}
                      />
                      <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={42} />
                      <RechartsTooltip
                        cursor={tooltipCursorLine}
                        content={
                          <ChartTooltip
                            labelFormatter={(label) => formatEthiopian(new Date(`${label}T12:00:00+03:00`))}
                            formatValue={(v) => number(v)}
                          />
                        }
                      />
                      <Bar
                        dataKey="success"
                        name="Successful"
                        fill={C.cobalt}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={18}
                        isAnimationActive={!reduceMotion}
                        animationDuration={800}
                      />
                      <Bar
                        dataKey="fail"
                        name="Failed"
                        fill={C.coral}
                        radius={[4, 4, 0, 0]}
                        maxBarSize={18}
                        isAnimationActive={!reduceMotion}
                        animationDuration={900}
                      />
                      <Line
                        type="monotone"
                        dataKey="avg"
                        name={`${avgWindow}-day average`}
                        stroke={C.gold}
                        strokeWidth={2}
                        dot={false}
                        activeDot={{ r: 4, fill: C.gold, stroke: '#fff', strokeWidth: 2 }}
                        isAnimationActive={!reduceMotion}
                        animationDuration={1000}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <ChartEmpty message="No actions were recorded in this window." height={290} />
              )}
            </ChartCard>

            <ChartCard
              className="lg:col-span-12 xl:col-span-4"
              title="Staff by role"
              subtitle="Accounts across the four college roles."
              icon={Users}
              bodyClassName="flex flex-col justify-between gap-4 pt-4"
            >
              {roleTotal ? (
                <>
                  <DonutChart
                    data={roleData}
                    centerValue={number(staff.total)}
                    centerLabel="staff accounts"
                    formatValue={(v) => number(v)}
                    size={190}
                    thickness={24}
                  />
                  <LegendRows
                    columns={1}
                    formatValue={(v) => number(v)}
                    items={roleData.map((r) => ({
                      label: r.label,
                      value: r.value,
                      color: r.color,
                      share: Math.round((r.value / roleTotal) * 100),
                    }))}
                  />
                </>
              ) : (
                <ChartEmpty message="Accounts will appear here as the team is added." height={270} />
              )}
            </ChartCard>
          </section>

          {/* Row B: status, areas, presence */}
          <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
            <ChartCard
              className="xl:col-span-4"
              title="Account status"
              subtitle="How staff accounts stand right now."
              icon={ShieldCheck}
              bodyClassName="flex flex-col gap-5"
            >
              {statusTotal ? (
                <>
                  <div>
                    <p className="tabular text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
                      {number(staff.active)}
                      <span className="ml-2 text-[13px] font-medium text-muted">of {number(statusTotal)} active</span>
                    </p>
                    <StackedBar className="mt-4" segments={statusSegments} height={12} />
                  </div>
                  <LegendRows
                    columns={1}
                    formatValue={(v) => number(v)}
                    items={statusSegments.map((s) => ({
                      label: s.label,
                      value: s.value,
                      color: s.color,
                      share: statusTotal ? Math.round((s.value / statusTotal) * 100) : 0,
                    }))}
                  />
                  <div className="grid grid-cols-3 gap-3 border-t border-line/80 pt-4">
                    {[
                      { label: 'Verified', value: number(staff.verified) },
                      { label: `New · ${days}d`, value: number(staff.new) },
                      { label: 'Locked', value: number(staff.locked) },
                    ].map((item) => (
                      <div key={item.label}>
                        <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <ChartEmpty message="No staff accounts recorded yet." height={250} />
              )}
            </ChartCard>

            <ChartCard
              className="xl:col-span-4"
              title="Activity by area"
              subtitle="Where changes happened in this window."
              icon={Activity}
              action={<span className="tabular font-mono text-[11px] text-muted">{number(activity.total)} events</span>}
            >
              {moduleData.length ? (
                <HorizontalBars data={moduleData} formatValue={(v) => number(v)} accentIndex={0} className="pt-1" />
              ) : (
                <ChartEmpty message="No audited action has been recorded in this window." height={250} />
              )}
            </ChartCard>

            <ChartCard
              className="md:col-span-2 xl:col-span-4"
              title="Session presence"
              subtitle="People online out of every live session."
              icon={MonitorSmartphone}
              bodyClassName="flex flex-col items-center justify-between gap-3"
            >
              <RadialGauge
                value={onlinePct}
                displayValue={number(sessions.online)}
                label="people online now"
                sublabel={`${onlinePct}% of ${number(sessions.active)} live sessions`}
                size={196}
                thickness={13}
                color={C.cobalt}
              />
              <div className="grid w-full grid-cols-3 gap-3 border-t border-line/80 pt-4">
                {[
                  { label: 'Signed in', value: number(sessions.signedIn) },
                  { label: 'Away', value: number(sessions.away) },
                  { label: `Ended · ${days}d`, value: number(sessions.terminated) },
                ].map((item) => (
                  <div key={item.label} className="text-center">
                    <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                  </div>
                ))}
              </div>
            </ChartCard>
          </section>

          {/* Row C: devices, heatmap, recent activity */}
          <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
            <ChartCard
              className="xl:col-span-4"
              title="Signed-in devices"
              subtitle="Live sessions by device type."
              icon={Fingerprint}
              bodyClassName="flex flex-col justify-center gap-2"
            >
              {deviceData.length ? (
                <PolarFan
                  data={deviceData}
                  centerValue={number(sessions.active)}
                  centerLabel="live sessions"
                  formatValue={(v) => number(v)}
                  columns={1}
                />
              ) : (
                <ChartEmpty message="No device is signed in at the moment." height={250} />
              )}
            </ChartCard>

            <ChartCard
              className="xl:col-span-4"
              title="Activity calendar"
              subtitle={`Daily action volume over the last ${days} days.`}
              icon={Clock3}
              bodyClassName="flex flex-col justify-center"
            >
              {hasDaily ? (
                <>
                  <div className="mx-auto w-full max-w-[300px]">
                    <ActivityHeatmap days={activity.daily} />
                  </div>
                  <div className="mt-5 grid w-full grid-cols-3 gap-3 border-t border-line/80 pt-4">
                    {[
                      { label: 'Total actions', value: number(activity.total) },
                      { label: 'Busiest day', value: busiestDay ? number(busiestDay.total) : '—' },
                      { label: 'Failed', value: number(activity.failed) },
                    ].map((item) => (
                      <div key={item.label} className="text-center">
                        <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <ChartEmpty message="Daily activity will appear here." height={230} />
              )}
            </ChartCard>

            <Card className="flex flex-col overflow-hidden xl:col-span-4">
              <CardHeader
                title="Recent activity"
                subtitle="Latest audited actions across the system."
                icon={ShieldCheck}
                action={
                  <Link
                    to="/admin/audit-logs"
                    className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand-700 transition-colors hover:bg-brand-50"
                  >
                    Open audit
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                }
              />
              <CardBody className="pt-3">
                <RecentActivity rows={activity.recent} />
              </CardBody>
            </Card>
          </section>

          {/* Quick actions */}
          <section className="grid gap-4 sm:grid-cols-3">
            {QUICK_ACTIONS.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="focus-ring group hover-lift flex items-center gap-3 rounded-[18px] glass px-4 py-3.5 transition-colors hover:border-brand-200"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${action.tile}`}>
                  <action.icon className="h-[18px] w-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">{action.label}</span>
                  <span className="mt-0.5 block truncate text-[11.5px] text-muted">{action.note}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </Link>
            ))}
          </section>

          <p className="flex items-center justify-center gap-2 pt-1 text-center text-[11px] text-muted">
            <CircleAlert className="h-3.5 w-3.5 text-gold-600" />
            Counts come from live accounts, sessions and audit records.
          </p>
        </>
      )}
    </div>
  );
}
