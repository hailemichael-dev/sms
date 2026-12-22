import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Award,
  BookOpen,
  CalendarRange,
  ClipboardCheck,
  FileBadge2,
  GraduationCap,
  Layers3,
  PieChart as PieIcon,
  Radar as RadarIcon,
  ScrollText,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  RadarChart,
  Radar,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import { api } from '../../lib/api';
import { REGISTRAR, displayDate, humanStatus, qualificationLabel, toneForStatus } from '../../lib/registrar';
import { number } from '../../lib/format';
import { useReducedMotion } from '../../lib/useReducedMotion';
import RegistrarPageHeader from '../../components/registrar/RegistrarPageHeader';
import Card, { CardBody, CardHeader } from '../../components/ui/Card';
import Badge from '../../components/ui/Badge';
import { ErrorState } from '../../components/ui/StatePanel';
import { Skeleton, SkeletonStats } from '../../components/ui/Skeleton';
import StatCard from '../../components/ui/StatCard';
import {
  C,
  ChartCard,
  ChartEmpty,
  ChartSkeleton,
  ChartTooltip,
  DonutChart,
  FunnelChart,
  HorizontalBars,
  RadialBars,
  SunburstChart,
  TreemapChart,
  axisTick,
  gridStroke,
  tooltipCursor,
  tooltipCursorLine,
} from '../../components/charts';

const quickLinks = [
  { to: '/registrar/students', label: 'Student register', icon: Users, hint: 'Profiles, photos, enrolment' },
  { to: '/registrar/curriculum', label: 'Curriculum', icon: ScrollText, hint: 'Plan, version and publish' },
  { to: '/registrar/results', label: 'Results review', icon: ClipboardCheck, hint: 'Approve and publish' },
  { to: '/registrar/graduation-eligibility', label: 'Graduation', icon: GraduationCap, hint: 'Evaluate eligibility' },
  { to: '/registrar/certificates', label: 'Certificates', icon: FileBadge2, hint: 'Issue and verify' },
];

const GRADE_BANDS = [
  { name: 'A band', grades: ['A+', 'A', 'A-'], color: C.cobalt },
  { name: 'B band', grades: ['B+', 'B', 'B-'], color: C.teal },
  { name: 'C band', grades: ['C+', 'C', 'C-'], color: C.gold },
  { name: 'D band', grades: ['D+', 'D', 'D-'], color: C.plum },
  { name: 'F band', grades: ['F'], color: C.coral },
];

const QUALIFICATION_COLORS = [C.cobalt, C.teal, C.gold, C.stone];

const clampPct = (value) => Math.max(0, Math.min(100, Math.round(Number(value) || 0)));

const EMPTY_OBJ = {};
const EMPTY_LIST = [];

export default function RegistrarDashboard() {
  const reduceMotion = useReducedMotion();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['registrar', 'dashboard'],
    queryFn: async () => (await api.get(`${REGISTRAR}/dashboard`)).data,
  });

  const metrics = data?.metrics ?? EMPTY_OBJ;
  const charts = data?.charts ?? EMPTY_OBJ;
  const graduation = charts.graduation ?? EMPTY_OBJ;

  const deptPerf = charts.deptPerformance ?? EMPTY_LIST;
  const gradeDist = charts.gradeDistribution ?? EMPTY_LIST;
  const offVelocity = charts.offeringVelocity ?? EMPTY_LIST;
  const compPerf = charts.componentPerformance ?? EMPTY_LIST;
  const byProgramme = charts.byProgramme ?? EMPTY_LIST;
  const byLevel = charts.byLevel ?? EMPTY_LIST;
  const byQualification = charts.byQualification ?? EMPTY_LIST;

  const gradeGroups = useMemo(() => {
    const counts = new Map(gradeDist.map((row) => [row.grade, Number(row.count) || 0]));
    const used = new Set();
    const groups = GRADE_BANDS.map((band) => {
      const children = band.grades
        .filter((grade) => (counts.get(grade) || 0) > 0)
        .map((grade) => {
          used.add(grade);
          return { name: grade, value: counts.get(grade) };
        });
      return { name: band.name, color: band.color, children };
    }).filter((g) => g.children.length > 0);
    const rest = gradeDist.filter((row) => !used.has(row.grade) && Number(row.count) > 0);
    if (rest.length) {
      groups.push({
        name: 'Other grades',
        color: C.stone,
        children: rest.map((row) => ({ name: row.grade, value: Number(row.count) || 0 })),
      });
    }
    return groups;
  }, [gradeDist]);

  const gradeTotal = gradeDist.reduce((sum, row) => sum + (Number(row.count) || 0), 0);

  const evaluationTotal = ['eligible', 'certificate_issued', 'pending_review', 'in_progress', 'not_eligible'].reduce(
    (sum, key) => sum + (Number(graduation[key]) || 0),
    0,
  );

  const coverageAxes = useMemo(() => {
    const velocityOpen = offVelocity.reduce((sum, row) => sum + (Number(row.open) || 0), 0);
    const velocityDone = offVelocity.reduce((sum, row) => sum + (Number(row.completed) || 0), 0);
    const perfTotal = deptPerf.reduce((sum, row) => sum + (Number(row.total) || 0), 0);
    const weighted = (key) =>
      perfTotal > 0
        ? deptPerf.reduce((sum, row) => sum + (Number(row[key]) || 0) * (Number(row.total) || 0), 0) / perfTotal
        : null;
    const passRate = weighted('passRate');
    const avgMark = weighted('avgMark');
    const cleared = (Number(graduation.eligible) || 0) + (Number(graduation.certificate_issued) || 0);

    return [
      metrics.students > 0
        ? { metric: 'Active students', score: clampPct((metrics.activeStudents / metrics.students) * 100) }
        : null,
      velocityOpen + velocityDone > 0
        ? { metric: 'Open offerings', score: clampPct((velocityOpen / (velocityOpen + velocityDone)) * 100) }
        : null,
      passRate !== null ? { metric: 'Pass rate', score: clampPct(passRate) } : null,
      avgMark !== null ? { metric: 'Average mark', score: clampPct(avgMark) } : null,
      evaluationTotal > 0 ? { metric: 'Graduation cleared', score: clampPct((cleared / evaluationTotal) * 100) } : null,
    ].filter(Boolean);
  }, [metrics.activeStudents, metrics.students, offVelocity, deptPerf, graduation, evaluationTotal]);

  if (error) {
    return (
      <div className="space-y-5">
        <RegistrarPageHeader title="Registrar dashboard" />
        <Card>
          <ErrorState
            message={error?.response?.data?.message || 'The Registrar dashboard could not be loaded.'}
            onRetry={refetch}
          />
        </Card>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <RegistrarPageHeader eyebrow="Registrar office" title="Records overview" />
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

  const levelData = byLevel.map((row) => ({
    label: `Year ${row.level ?? '—'}`,
    value: Number(row.count) || 0,
    color: C.cobalt,
  }));

  const qualificationData = byQualification
    .filter((row) => Number(row.count) > 0)
    .map((row, index) => ({
      label: qualificationLabel(row.type),
      value: Number(row.count) || 0,
      color: QUALIFICATION_COLORS[index % QUALIFICATION_COLORS.length],
    }));
  const qualificationTotal = qualificationData.reduce((sum, row) => sum + row.value, 0);

  const programmeTreemap = byProgramme
    .filter((row) => Number(row.count) > 0)
    .map((row) => ({ label: row.code || row.name, value: Number(row.count) || 0 }));

  const velocityData = offVelocity.map((row) => ({
    code: row.code,
    name: row.name,
    open: Number(row.open) || 0,
    completed: Number(row.completed) || 0,
    total: Number(row.total) || 0,
  }));

  const componentData = compPerf.map((row) => ({
    label: row.name,
    value: Number(row.pct) || 0,
    meta: `${row.avgScore} / ${row.avgMax} average score`,
    color: C.cobalt,
  }));

  const graduationStages = [
    { key: 'eligible', label: 'Eligible', color: C.cobalt },
    { key: 'certificate_issued', label: 'Certificate issued', color: C.teal },
    { key: 'pending_review', label: 'Pending review', color: C.gold },
    { key: 'in_progress', label: 'In progress', color: C.cobaltLight },
    { key: 'not_eligible', label: 'Not eligible', color: C.coral },
  ].map((stage) => ({ ...stage, value: Number(graduation[stage.key]) || 0 }));

  return (
    <div className="space-y-6">
      <RegistrarPageHeader
        eyebrow="Registrar office"
        title="Records overview"
        subtitle="Enrolment, curriculum, results and graduation — resolved live from the records held by the college."
        actions={
          <>
            {data?.currentYear?.label ? (
              <Badge tone="neutral" className="gap-2 px-3 py-1.5 text-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-gold-500" aria-hidden="true" />
                {data.currentYear.label}
              </Badge>
            ) : null}
            <Link
              to="/registrar/students"
              className="focus-ring inline-flex h-10 items-center justify-center gap-2 rounded-[10px] bg-brand-600 px-4 text-[13px] font-semibold text-white transition-colors hover:bg-brand-700"
            >
              Open student register
              <ArrowRight className="h-4 w-4" />
            </Link>
          </>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={Users}
          label="Students"
          value={number(metrics.students)}
          hint={`${number(metrics.activeStudents)} active`}
          tone="indigo"
        />
        <StatCard
          icon={BookOpen}
          label="Open offerings"
          value={number(metrics.openOfferings)}
          hint={`${number(metrics.activeRegistrations)} active registrations`}
          tone="emerald"
        />
        <StatCard
          icon={ClipboardCheck}
          label="Results waiting"
          value={number(metrics.pendingResults)}
          hint="Submitted or under review"
          tone="amber"
        />
        <StatCard
          icon={Award}
          label="Certificates issued"
          value={number(metrics.issuedCertificates)}
          hint={`${number(metrics.eligibleStudents)} eligible students`}
          tone="violet"
        />
      </section>

      {/* Row 1 — department performance + grade bands */}
      <section className="grid gap-5 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-12 xl:col-span-8"
          title="Department performance"
          subtitle="Average total mark (bars) and pass rate (line) for departments with published results."
          icon={TrendingUp}
          action={
            <div className="hidden items-center gap-3 text-[11px] font-medium text-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.cobalt }} />
                Average mark
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: C.gold }} />
                Pass rate
              </span>
            </div>
          }
          bodyClassName="pt-4"
        >
          {deptPerf.length ? (
            <div className="h-[290px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={deptPerf} margin={{ top: 8, right: 4, left: -16, bottom: 4 }} barGap={4}>
                  <CartesianGrid stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="code"
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={deptPerf.length > 5 ? -22 : 0}
                    textAnchor={deptPerf.length > 5 ? 'end' : 'middle'}
                    height={deptPerf.length > 5 ? 46 : 28}
                  />
                  <YAxis yAxisId="left" domain={[0, 100]} tick={axisTick} axisLine={false} tickLine={false} width={44} />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <RechartsTooltip
                    cursor={tooltipCursorLine}
                    content={
                      <ChartTooltip
                        labelFormatter={(label, payload) => {
                          const row = payload?.[0]?.payload;
                          return row ? `${row.name} · ${number(row.total)} results` : label;
                        }}
                        formatValue={(v, item) =>
                          item?.name === 'Pass rate' ? `${Number(v).toFixed(1)}%` : Number(v).toFixed(1)
                        }
                      />
                    }
                  />
                  <Bar
                    yAxisId="left"
                    dataKey="avgMark"
                    name="Average mark"
                    fill={C.cobalt}
                    radius={[5, 5, 0, 0]}
                    maxBarSize={30}
                    isAnimationActive={!reduceMotion}
                    animationDuration={800}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="passRate"
                    name="Pass rate"
                    stroke={C.gold}
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: C.gold, stroke: '#fff', strokeWidth: 2 }}
                    activeDot={{ r: 5, fill: C.gold, stroke: '#fff', strokeWidth: 2 }}
                    isAnimationActive={!reduceMotion}
                    animationDuration={1000}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty message="No departmental marks have been published yet." height={290} />
          )}
        </ChartCard>

        <ChartCard
          className="lg:col-span-12 xl:col-span-4"
          title="Grade distribution"
          subtitle="Published letter grades grouped into bands."
          icon={Award}
          bodyClassName="pt-4"
        >
          {gradeGroups.length ? (
            <SunburstChart
              groups={gradeGroups}
              centerValue={number(gradeTotal)}
              centerLabel="grades recorded"
              formatValue={(v) => number(v)}
            />
          ) : (
            <ChartEmpty message="No letter grades have been recorded yet." height={280} />
          )}
        </ChartCard>
      </section>

      {/* Row 2 — programmes, levels, qualifications */}
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-5"
          title="Active students by programme"
          subtitle="The six largest programmes in the active register."
          icon={Layers3}
          bodyClassName="flex flex-col justify-center"
        >
          {programmeTreemap.length ? (
            <TreemapChart data={programmeTreemap} formatValue={(v) => `${number(v)} students`} />
          ) : (
            <ChartEmpty message="No active students are recorded yet." height={230} />
          )}
        </ChartCard>

        <ChartCard
          className="xl:col-span-3"
          title="Enrolment by year"
          subtitle="Active students at each level of study."
          icon={Users}
          bodyClassName="flex flex-col justify-center"
        >
          {levelData.length ? (
            <HorizontalBars data={levelData} formatValue={(v) => `${number(v)} students`} accentIndex={0} className="pt-1" />
          ) : (
            <ChartEmpty message="No active enrolment recorded yet." height={230} />
          )}
        </ChartCard>

        <ChartCard
          className="md:col-span-2 xl:col-span-4"
          title="Qualification mix"
          subtitle="Active students by programme qualification type."
          icon={PieIcon}
          bodyClassName="flex flex-col justify-between gap-4 pt-4"
        >
          {qualificationTotal ? (
            <>
              <DonutChart
                data={qualificationData}
                centerValue={number(qualificationTotal)}
                centerLabel="active students"
                formatValue={(v) => number(v)}
                size={182}
                thickness={23}
              />
              <ul className="grid gap-2">
                {qualificationData.map((row) => (
                  <li key={row.label} className="flex items-center gap-2.5 text-xs">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                      style={{ backgroundColor: row.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-ink-soft">{row.label}</span>
                    <span className="tabular font-mono text-[11.5px] font-semibold text-ink">{number(row.value)}</span>
                    <span className="tabular w-9 text-right font-mono text-[11px] text-muted">
                      {Math.round((row.value / qualificationTotal) * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <ChartEmpty message="No active students are recorded yet." height={250} />
          )}
        </ChartCard>
      </section>

      {/* Row 3 — offering velocity + coverage radar */}
      <section className="grid gap-5 lg:grid-cols-12">
        <ChartCard
          className="lg:col-span-12 xl:col-span-7"
          title="Offering velocity"
          subtitle="Open and completed course offerings by department."
          icon={BookOpen}
          action={
            <div className="hidden items-center gap-3 text-[11px] font-medium text-muted sm:flex">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.cobalt }} />
                Open
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.teal }} />
                Completed
              </span>
            </div>
          }
          bodyClassName="pt-4"
        >
          {velocityData.length ? (
            <div className="h-[268px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={velocityData} margin={{ top: 8, right: 4, left: -16, bottom: 4 }} barGap={3}>
                  <CartesianGrid stroke={gridStroke} vertical={false} />
                  <XAxis
                    dataKey="code"
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    interval={0}
                    angle={velocityData.length > 5 ? -22 : 0}
                    textAnchor={velocityData.length > 5 ? 'end' : 'middle'}
                    height={velocityData.length > 5 ? 46 : 28}
                  />
                  <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={44} />
                  <RechartsTooltip
                    cursor={tooltipCursor}
                    content={
                      <ChartTooltip
                        labelFormatter={(label, payload) => {
                          const row = payload?.[0]?.payload;
                          return row ? `${row.name} · ${number(row.total)} offerings` : label;
                        }}
                        formatValue={(v) => number(v)}
                        hideZero
                      />
                    }
                  />
                  <Bar
                    dataKey="open"
                    name="Open"
                    fill={C.cobalt}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                    isAnimationActive={!reduceMotion}
                    animationDuration={800}
                  />
                  <Bar
                    dataKey="completed"
                    name="Completed"
                    fill={C.teal}
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                    isAnimationActive={!reduceMotion}
                    animationDuration={950}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty message="No course offerings recorded yet." height={268} />
          )}
        </ChartCard>

        <ChartCard
          className="lg:col-span-12 xl:col-span-5"
          title="Records coverage"
          subtitle="Current ratios derived from live records; 100% is the benchmark."
          icon={RadarIcon}
          bodyClassName="flex flex-col justify-center pt-2"
        >
          {coverageAxes.length >= 3 ? (
            <div className="h-[268px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="52%" outerRadius="72%" data={coverageAxes}>
                  <PolarGrid stroke={C.line} />
                  <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10.5, fill: C.inkSoft, fontFamily: '"Plus Jakarta Sans", sans-serif' }} />
                  <PolarRadiusAxis
                    angle={90}
                    domain={[0, 100]}
                    tickCount={5}
                    tick={{ fontSize: 9, fill: C.muted, fontFamily: 'JetBrains Mono, monospace' }}
                    axisLine={false}
                  />
                  <RechartsTooltip
                    content={<ChartTooltip formatValue={(v) => `${Math.round(Number(v))}%`} />}
                  />
                  <Radar
                    name="Coverage"
                    dataKey="score"
                    stroke={C.cobalt}
                    strokeWidth={2}
                    fill={C.cobalt}
                    fillOpacity={0.18}
                    dot={{ r: 3, fill: C.cobalt, stroke: '#fff', strokeWidth: 1.5 }}
                    isAnimationActive={!reduceMotion}
                    animationDuration={900}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <ChartEmpty message="Not enough published records to compare coverage yet." height={268} />
          )}
        </ChartCard>
      </section>

      {/* Row 4 — components, graduation, calendar */}
      <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
        <ChartCard
          className="xl:col-span-4"
          title="Assessment component yield"
          subtitle="Average score as a share of the maximum, per component."
          icon={Award}
          bodyClassName="flex flex-col justify-center"
        >
          {componentData.length ? (
            <RadialBars
              data={componentData}
              formatValue={(v) => `${Number(v).toFixed(1)}%`}
            />
          ) : (
            <ChartEmpty message="No assessment component marks recorded yet." height={230} />
          )}
        </ChartCard>

        <ChartCard
          className="xl:col-span-4"
          title="Graduation pipeline"
          subtitle="Latest evaluation per student, by outcome."
          icon={GraduationCap}
          footer={
            evaluationTotal
              ? `${number(evaluationTotal)} students evaluated · ${number(graduation.eligible)} currently eligible`
              : null
          }
        >
          {evaluationTotal ? (
            <FunnelChart stages={graduationStages} formatValue={(v) => number(v)} />
          ) : (
            <ChartEmpty message="No graduation evaluation has been recorded yet." height={230} />
          )}
        </ChartCard>

        <Card className="flex flex-col overflow-hidden xl:col-span-4">
          <CardHeader
            title="Academic year & window"
            subtitle="The calendar drives registration windows and plan selection."
            icon={CalendarRange}
            action={
              <Link
                to="/registrar/academic-calendar"
                className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand-700 transition-colors hover:bg-brand-50"
              >
                Manage
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardBody className="flex flex-1 flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <div className="rounded-[12px] border border-line bg-paper-2/60 px-4 py-3">
                <p className="text-[11px] font-semibold text-muted">Academic year</p>
                <p className="mt-1 text-[15px] font-semibold text-ink">
                  {data?.currentYear?.label || 'Not configured'}
                </p>
                {data?.currentYear ? (
                  <p className="mt-0.5 text-xs text-ink-soft">
                    {displayDate(data.currentYear.startDate)} – {displayDate(data.currentYear.endDate)}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-gold-600">Create the academic year before opening registration.</p>
                )}
              </div>
              <div className="rounded-[12px] border border-line bg-paper-2/60 px-4 py-3">
                <p className="text-[11px] font-semibold text-muted">Registration window</p>
                {data?.registrationWindow ? (
                  <>
                    <p className="mt-1 flex items-center gap-2 text-[15px] font-semibold text-ink">
                      <span className="truncate">{data.registrationWindow.title}</span>
                      <Badge tone="success">Open now</Badge>
                    </p>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {data.registrationWindow.term ? `${data.registrationWindow.term} · ` : ''}
                      {displayDate(data.registrationWindow.startDate)} – {displayDate(data.registrationWindow.endDate)}
                    </p>
                  </>
                ) : (
                  <>
                    <p className="mt-1 text-[15px] font-semibold text-ink">Closed</p>
                    <p className="mt-0.5 text-xs text-ink-soft">No registration event covers today.</p>
                  </>
                )}
              </div>
            </div>
            <div className="mt-auto grid grid-cols-3 gap-x-3 gap-y-3 border-t border-line/80 pt-4">
              {[
                { label: 'Programmes', value: number(metrics.programmes) },
                { label: 'Departments', value: number(metrics.departments) },
                { label: 'Courses', value: number(metrics.courses) },
                { label: 'Published plans', value: number(metrics.publishedPlans) },
                { label: 'Batches', value: number(metrics.batches) },
                { label: 'Unread notices', value: number(metrics.unreadNotifications) },
              ].map((item) => (
                <div key={item.label}>
                  <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </section>

      {/* Row 5 — recent activity + quick links */}
      <section className="grid gap-5 lg:grid-cols-12">
        <Card className="flex flex-col overflow-hidden lg:col-span-7">
          <CardHeader
            title="Recent registrar activity"
            subtitle="Actions recorded in the audit trail."
            icon={ClipboardCheck}
            action={
              <Link
                to="/registrar/reports"
                className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand-700 transition-colors hover:bg-brand-50"
              >
                Reports
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <CardBody className="pt-3">
            {!data?.recentActivity?.length ? (
              <p className="py-8 text-center text-sm text-muted">No Registrar action has been recorded yet.</p>
            ) : (
              <ul className="divide-y divide-line/70">
                {data.recentActivity.map((row) => (
                  <li key={row.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-gold-500" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-ink">
                        {humanStatus(row.action?.split('.').pop())}
                      </p>
                      <p className="truncate text-[11.5px] text-muted">
                        {row.targetType || 'Record'} · {displayDate(row.at)}
                      </p>
                    </div>
                    <Badge tone={toneForStatus(row.status)}>{humanStatus(row.status || 'recorded')}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>

        <Card className="flex flex-col overflow-hidden lg:col-span-5">
          <CardHeader title="Jump into the workspace" subtitle="The records you reach for most." icon={ArrowRight} />
          <CardBody className="space-y-2 pt-3">
            {quickLinks.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="focus-ring group flex items-center gap-3 rounded-[12px] border border-transparent px-2.5 py-2.5 transition-colors hover:border-line hover:bg-paper-2"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-paper-2 text-ink-soft ring-1 ring-line">
                  <item.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-semibold text-ink">{item.label}</span>
                  <span className="block truncate text-[11.5px] text-muted">{item.hint}</span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-ink" />
              </Link>
            ))}
          </CardBody>
        </Card>
      </section>
    </div>
  );
}
