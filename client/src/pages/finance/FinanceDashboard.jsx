import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  FileCheck,
  Layers,
  PieChart as PieIcon,
  Receipt,
  RefreshCw,
  TrendingUp,
  Users,
  Wallet,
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
import { api } from '../../lib/api';
import { formatEthiopian } from '../../lib/ethiopianDate';
import { number } from '../../lib/format';
import { useReducedMotion } from '../../lib/useReducedMotion';
import PageHeader from '../../components/ui/PageHeader';
import Card from '../../components/ui/Card';
import StatCard from '../../components/ui/StatCard';
import Button from '../../components/ui/Button';
import { Skeleton, SkeletonStats } from '../../components/ui/Skeleton';
import {
  C,
  ChartCard,
  ChartEmpty,
  ChartSkeleton,
  ChartTooltip,
  BulletBars,
  DonutChart,
  HorizontalBars,
  LegendRows,
  PolarFan,
  RadialBars,
  RadialGauge,
  StackedBar,
  axisTick,
  etbCompact,
  gridStroke,
  tooltipCursorLine,
} from '../../components/charts';

const METHOD_LABELS = {
  cbe_receipt: 'CBE receipt',
  cash: 'Cash',
  manual: 'Manual entry',
  chapa: 'Chapa',
};

const METHOD_COLORS = [C.cobalt, C.teal, C.gold, C.plum, C.stone];

const CYCLE_STATUSES = [
  { key: 'open', label: 'Open', color: C.cobalt },
  { key: 'closed', label: 'Closed', color: C.teal },
  { key: 'draft', label: 'Draft', color: C.stone },
  { key: 'cancelled', label: 'Cancelled', color: C.coral },
];

const SHORTCUTS = [
  { to: '/accountant/cycles', label: 'Monthly fee cycles', note: 'Cycles and deadlines', icon: CalendarDays, tile: 'bg-[#eaf2ff] text-[#2563eb]' },
  { to: '/accountant/collections', label: 'Student collections', note: 'Charges, cash and waivers', icon: Receipt, tile: 'bg-[#e7fbf0] text-[#16a35d]' },
  { to: '/accountant/ledger', label: 'Official receipts', note: 'Receipts and reversals', icon: FileCheck, tile: 'bg-[#fff5e6] text-[#e2830a]' },
  { to: '/accountant/analytics', label: 'Finance analytics', note: 'Charts, reports and exports', icon: BarChart3, tile: 'bg-[#f2efff] text-[#7c3aed]' },
];

const etb = (value, digits = 0) =>
  `${(Number(value) || 0).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits })} ETB`;

const dueLabel = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : formatEthiopian(date);
};

const humanize = (value) =>
  String(value || '')
    .replaceAll('_', ' ')
    .replace(/^\w/, (letter) => letter.toUpperCase());

export default function FinanceDashboard() {
  const reduceMotion = useReducedMotion();
  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['finance', 'dashboard'],
    queryFn: async () => {
      const res = await api.get('/finance/dashboard');
      return res.data;
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Accountant workspace" title="Collections overview" />
        <SkeletonStats />
        <div className="grid gap-5 lg:grid-cols-12">
          <Card className="p-6 lg:col-span-8">
            <Skeleton className="h-5 w-48" />
            <ChartSkeleton height={280} />
          </Card>
          <Card className="p-6 lg:col-span-4">
            <Skeleton className="h-5 w-36" />
            <ChartSkeleton height={280} />
          </Card>
        </div>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Accountant workspace" title="Collections overview" />
        <Card>
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <p className="text-sm font-semibold text-ink">The finance dashboard could not be loaded.</p>
            <p className="mt-1 text-xs text-muted">Check the connection and try again.</p>
            <Button variant="secondary" size="sm" className="mt-4" onClick={() => refetch()}>
              Try again
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const overview = data?.overview ?? {};
  const statusSplit = data?.statusSplit ?? {};
  const monthlyTrend = data?.monthlyTrend ?? [];
  const programmeBreakdown = data?.programmeBreakdown ?? [];
  const paymentMethodBreakdown = data?.paymentMethodBreakdown ?? [];
  const departmentBreakdown = data?.departmentBreakdown ?? [];
  const cycleStatusCounts = data?.cycleStatusCounts ?? {};
  const topDebtors = data?.topDebtors ?? [];

  const collected = Number(overview.totalCollectedEtb) || 0;
  const outstanding = Number(overview.totalOutstandingEtb) || 0;
  const billed = Number(overview.totalBilledEtb) || 0;
  const percentPaid = Math.max(0, Math.min(100, Number(overview.percentPaid) || 0));

  // 13-month trend with a running cumulative total, both in ETB.
  const trendRows = monthlyTrend.map((row, index) => {
    const collectedValue = (Number(row.collectedSantim) || 0) / 100;
    const cumulative = monthlyTrend
      .slice(0, index + 1)
      .reduce((sum, item) => sum + (Number(item.collectedSantim) || 0) / 100, 0);
    return {
      title: row.title,
      month: row.monthName ? row.monthName.slice(0, 3) : row.title,
      monthName: row.monthName || row.title,
      collected: collectedValue,
      billed: (Number(row.billedSantim) || 0) / 100,
      cumulative,
      status: row.status,
    };
  });
  const hasTrend = trendRows.some((row) => row.collected > 0 || row.cumulative > 0);

  // Paid / unpaid / waived are mutually exclusive charge states.
  // Overdue is a subset of unpaid, so it is reported separately rather than as a slice.
  const statusData = [
    { label: 'Paid', value: Number(statusSplit.paid) || 0, color: C.teal },
    { label: 'Unpaid', value: Number(statusSplit.unpaid) || 0, color: C.gold },
    { label: 'Waived', value: Number(statusSplit.waived) || 0, color: C.plum },
  ].filter((row) => row.value > 0);
  const chargeTotal = statusData.reduce((sum, row) => sum + row.value, 0);

  const programmeRows = programmeBreakdown
    .filter((row) => Number(row.totalBilledEtb) > 0 || Number(row.collectedEtb) > 0)
    .map((row) => ({
      label: row.programme || 'Unassigned',
      value: Math.max(0, Math.min(100, Number(row.percent) || 0)),
      meta: `${number(row.studentsCount)} students · ${etbCompact(row.collectedEtb)} of ${etbCompact(row.totalBilledEtb)} ETB`,
      color: C.cobalt,
    }));

  const methodTotalSantim = paymentMethodBreakdown.reduce((sum, row) => sum + (Number(row.totalSantim) || 0), 0);
  const methodData = paymentMethodBreakdown
    .filter((row) => Number(row.totalSantim) > 0)
    .map((row, index) => ({
      label: METHOD_LABELS[row.method] || humanize(row.method) || 'Other',
      value: Number(row.totalSantim) || 0,
      color: METHOD_COLORS[index % METHOD_COLORS.length],
    }));

  const departmentRows = departmentBreakdown
    .filter((row) => Number(row.totalBilledEtb) > 0 || Number(row.collectedEtb) > 0)
    .map((row) => ({
      label: row.department || 'Unassigned',
      value: Number(row.collectedEtb) || 0,
      max: Number(row.totalBilledEtb) || 0,
      share: Number(row.percent) || 0,
      meta: `${number(row.studentsCount)} charges`,
    }));

  const debtorRows = topDebtors
    .filter((row) => Number(row.outstandingEtb) > 0)
    .map((row) => ({
      key: row.studentId || row.studentName,
      label: row.studentName || row.studentId || 'Student',
      value: Number(row.outstandingEtb) || 0,
      meta: `${row.studentId || 'No ID'} · due ${dueLabel(row.dueAt)}`,
    }));

  const cycleSegments = CYCLE_STATUSES.map((status) => ({
    label: status.label,
    value: Number(cycleStatusCounts[status.key]) || 0,
    color: status.color,
  })).filter((row) => row.value > 0);
  const cycleTotal = cycleSegments.reduce((sum, row) => sum + row.value, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Accountant workspace"
        title="Collections overview"
        subtitle="Fee cycles, confirmed payments and outstanding balances across the college."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => refetch()} loading={isFetching}>
              {isFetching ? null : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </Button>
            <Link
              to="/accountant/cycles"
              className="focus-ring inline-flex h-9 items-center justify-center gap-2 rounded-[10px] border border-brand-600 bg-brand-600 px-3 text-xs font-semibold text-white transition-colors hover:bg-brand-700"
            >
              New fee cycle
            </Link>
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Wallet}
          label="Total collected"
          value={`${etbCompact(collected)} ETB`}
          hint={`${percentPaid}% of billed fees settled`}
          tone="emerald"
        />
        <StatCard
          icon={Receipt}
          label="Outstanding balance"
          value={`${etbCompact(outstanding)} ETB`}
          hint="Unpaid student charges"
          tone="amber"
        />
        <StatCard
          icon={AlertTriangle}
          label="Overdue charges"
          value={number(overview.overdueCount)}
          hint="Unpaid charges past their due date"
          tone="rose"
        />
        <StatCard
          icon={Layers}
          label="Total billed"
          value={`${etbCompact(billed)} ETB`}
          hint="Collected plus outstanding"
          tone="slate"
        />
      </section>

      {/* Shortcuts */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {SHORTCUTS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="focus-ring group hover-lift flex items-center gap-3 rounded-[18px] glass px-4 py-3.5 transition-colors hover:border-brand-200"
          >
            <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${item.tile}`}>
              <item.icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold text-ink">{item.label}</span>
              <span className="mt-0.5 block truncate text-[11.5px] text-muted">{item.note}</span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-ink" />
          </Link>
        ))}
      </section>

      {/* Row 1 — 13-month hybrid trend + collection rate gauge */}
      <section className="grid gap-5 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-12 xl:col-span-8"
          title="13-month collection trend"
          subtitle="Collected each Ethiopian month (bars) with the running cumulative total (line)."
          icon={TrendingUp}
          action={
            <div className="hidden items-center gap-3 text-[11px] font-medium text-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.cobalt }} />
                Collected
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: C.gold }} />
                Cumulative
              </span>
            </div>
          }
          bodyClassName="pt-4"
        >
          {hasTrend ? (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={trendRows} margin={{ top: 8, right: 2, left: -12, bottom: 4 }} barGap={2}>
                  <CartesianGrid stroke={gridStroke} vertical={false} />
                  <XAxis dataKey="month" tick={axisTick} axisLine={false} tickLine={false} interval={0} minTickGap={8} />
                  <YAxis
                    yAxisId="left"
                    tickFormatter={(v) => etbCompact(v)}
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    width={46}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={(v) => etbCompact(v)}
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    width={44}
                  />
                  <RechartsTooltip
                    cursor={tooltipCursorLine}
                    content={
                      <ChartTooltip
                        labelFormatter={(label, payload) => payload?.[0]?.payload?.title || label}
                        formatValue={(v) => etb(v)}
                      />
                    }
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="collected"
                    name="Collected"
                    fill={C.cobalt}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={22}
                    isAnimationActive={!reduceMotion}
                    animationDuration={800}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulative"
                    name="Cumulative"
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
            <ChartEmpty message="No fee collection cycles recorded yet." height={290} />
          )}
        </ChartCard>

        <ChartCard
          className="lg:col-span-12 xl:col-span-4"
          title="Collection rate"
          subtitle="Share of all billed fees confirmed as collected."
          icon={Wallet}
          bodyClassName="flex flex-col items-center justify-between gap-3"
        >
          <RadialGauge
            value={percentPaid}
            displayValue={`${percentPaid}%`}
            label="of billed fees collected"
            sublabel={`${etbCompact(collected)} of ${etbCompact(billed)} ETB`}
            size={196}
            thickness={13}
            color={C.cobalt}
          />
          <div className="grid w-full grid-cols-3 gap-3 border-t border-line/80 pt-4">
            {[
              { label: 'Collected', value: `${etbCompact(collected)}` },
              { label: 'Outstanding', value: `${etbCompact(outstanding)}` },
              { label: 'Billed', value: `${etbCompact(billed)}` },
            ].map((item) => (
              <div key={item.label} className="text-center">
                <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                <p className="mt-0.5 text-[11px] text-muted">{item.label} (ETB)</p>
              </div>
            ))}
          </div>
        </ChartCard>
      </section>

      {/* Row 2 — status, programme settlement, payment methods */}
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-4"
          title="Charge status"
          subtitle="Student fee charges by current state."
          icon={PieIcon}
          bodyClassName="flex flex-col justify-between gap-4 pt-4"
          footer={
            chargeTotal ? (
              <span className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: C.coral }} aria-hidden="true" />
                {number(statusSplit.overdue)} unpaid charge{Number(statusSplit.overdue) === 1 ? ' is' : 's are'} past
                the due date.
              </span>
            ) : null
          }
        >
          {chargeTotal ? (
            <>
              <DonutChart
                data={statusData}
                centerValue={number(chargeTotal)}
                centerLabel="charges"
                formatValue={(v) => number(v)}
                size={188}
                thickness={24}
              />
              <LegendRows
                columns={1}
                formatValue={(v) => number(v)}
                items={statusData.map((row) => ({
                  label: row.label,
                  value: row.value,
                  color: row.color,
                  share: Math.round((row.value / chargeTotal) * 100),
                }))}
              />
            </>
          ) : (
            <ChartEmpty message="Charges will appear here once a fee cycle opens." height={260} />
          )}
        </ChartCard>

        <ChartCard
          className="xl:col-span-4"
          title="Settlement by programme"
          subtitle="Collected share of billed fees for each programme."
          icon={Users}
        >
          {programmeRows.length ? (
            <RadialBars
              data={programmeRows}
              formatValue={(v) => `${Math.round(v)}%`}
            />
          ) : (
            <ChartEmpty message="No programme collections recorded yet." height={250} />
          )}
        </ChartCard>

        <ChartCard
          className="md:col-span-2 xl:col-span-4"
          title="Payment methods"
          subtitle="Confirmed payments by channel."
          icon={CreditCard}
          bodyClassName="flex flex-col justify-center gap-2"
        >
          {methodData.length ? (
            <PolarFan
              data={methodData}
              centerValue={etbCompact(methodTotalSantim / 100)}
              centerLabel="ETB collected"
              formatValue={(v) => `${etbCompact(Number(v) / 100)} ETB`}
              columns={1}
            />
          ) : (
            <ChartEmpty message="No confirmed payment has been recorded yet." height={250} />
          )}
        </ChartCard>
      </section>

      {/* Row 3 — departments, debtors, cycles */}
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-5"
          title="Collections by department"
          subtitle="Collected against billed for the largest departments."
          icon={Building2}
          bodyClassName="flex flex-col justify-center"
        >
          {departmentRows.length ? (
            <BulletBars
              data={departmentRows}
              formatValue={(v) => `${etbCompact(v)} ETB`}
              formatShare={(v) => `${Math.round(v)}%`}
            />
          ) : (
            <ChartEmpty message="No department charges recorded yet." height={250} />
          )}
        </ChartCard>

        <ChartCard
          className="xl:col-span-4"
          title="Largest outstanding balances"
          subtitle="Students with the highest unpaid totals."
          icon={AlertTriangle}
          footer={debtorRows.length ? `${debtorRows.length} student${debtorRows.length === 1 ? '' : 's'} shown · ranked by amount due` : null}
        >
          {debtorRows.length ? (
            <HorizontalBars
              data={debtorRows}
              formatValue={(v) => `${(Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} ETB`}
              accentIndex={0}
            />
          ) : (
            <ChartEmpty message="No outstanding balance recorded." height={250} />
          )}
        </ChartCard>

        <ChartCard
          className="md:col-span-2 xl:col-span-3"
          title="Fee cycles"
          subtitle="Every cycle by status."
          icon={Layers}
          bodyClassName="flex flex-col justify-center"
          footer={
            <div className="flex flex-col gap-1.5">
              <span className="flex items-center justify-between gap-3">
                <span>Payments to review</span>
                <span className="tabular font-mono font-semibold text-ink">{number(overview.reviewQueueCount)}</span>
              </span>
              <span className="flex items-center justify-between gap-3">
                <span>Verifier health</span>
                <span className="font-semibold text-teal">{humanize(overview.verifierHealth || 'unknown')}</span>
              </span>
            </div>
          }
        >
          {cycleTotal ? (
            <div className="space-y-5">
              <div>
                <p className="tabular text-[28px] font-semibold leading-none tracking-[-0.02em] text-ink">
                  {number(cycleTotal)}
                  <span className="ml-2 text-[13px] font-medium text-muted">cycles</span>
                </p>
                <StackedBar className="mt-4" segments={cycleSegments} height={12} />
              </div>
              <LegendRows
                columns={1}
                formatValue={(v) => number(v)}
                items={cycleSegments.map((row) => ({
                  label: row.label,
                  value: row.value,
                  color: row.color,
                  share: Math.round((row.value / cycleTotal) * 100),
                }))}
              />
            </div>
          ) : (
            <ChartEmpty message="No payment cycles recorded yet." height={220} />
          )}
        </ChartCard>
      </section>
    </div>
  );
}
