import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
} from 'recharts';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  GraduationCap,
  Layers3,
  TrendingUp,
  Users,
  PieChart as PieIcon,
  Gauge,
} from 'lucide-react';
import { api } from '../../lib/api';
import { classMeta, classTitle, displayDate, periodLabel, statusLabel } from '../../lib/teacher';
import { formatEthiopian } from '../../lib/ethiopianDate';
import { number } from '../../lib/format';
import { useReducedMotion } from '../../lib/useReducedMotion';
import TeacherPageHeader from '../../components/teacher/TeacherPageHeader';
import Badge from '../../components/ui/Badge';
import Card, { CardBody, CardHeader } from '../../components/ui/Card';
import { EmptyState, ErrorState } from '../../components/ui/StatePanel';
import { Skeleton, SkeletonStats } from '../../components/ui/Skeleton';
import StatCard from '../../components/ui/StatCard';
import {
  C,
  ChartCard,
  ChartEmpty,
  ChartSkeleton,
  ChartTooltip,
  DonutChart,
  PolarFan,
  RadialBars,
  RadialGauge,
  TreemapChart,
  BubbleChart,
  LegendRows,
  axisTick,
  gridStroke,
  tooltipCursor,
  tooltipCursorLine,
} from '../../components/charts';

const STATUS_COLORS = {
  draft: C.stone,
  published: C.cobalt,
  closed: C.gold,
  submitted: C.teal,
};

const STATUS_LABELS = {
  draft: 'Draft',
  published: 'Published',
  closed: 'Closed',
  submitted: 'Submitted',
};

const EMPTY_OBJ = {};
const EMPTY_LIST = [];

const assessmentCounts = (course) => {
  const a = course.assessments || {};
  return {
    draft: a.draft || 0,
    published: a.published || 0,
    closed: a.closed || 0,
    submitted: a.submitted || 0,
  };
};

const totalAssessments = (counts) => counts.draft + counts.published + counts.closed + counts.submitted;

export default function TeacherDashboard() {
  const reduceMotion = useReducedMotion();
  const query = useQuery({
    queryKey: ['teacher', 'dashboard'],
    queryFn: async () => (await api.get('/teacher/dashboard')).data,
  });

  const data = query.data ?? EMPTY_OBJ;
  const summary = data.summary ?? EMPTY_OBJ;
  const courses = data.courses ?? EMPTY_LIST;
  const recentAttendance = data.recentAttendance ?? EMPTY_LIST;

  const courseRows = useMemo(
    () =>
      courses.map((course) => {
        const counts = assessmentCounts(course);
        return {
          id: course.id,
          code: course.courseCode || course.courseTitle || 'Class',
          title: classTitle(course),
          short: (course.courseCode || course.courseTitle || 'Class').slice(0, 14),
          students: course.studentCount ?? 0,
          drafts: course.attendanceDrafts ?? 0,
          credits: Number(course.creditHours) || 0,
          counts,
          assessments: totalAssessments(counts),
        };
      }),
    [courses],
  );

  const assessmentTotals = useMemo(() => {
    if (data.assessmentTotals) return data.assessmentTotals;
    return courseRows.reduce(
      (acc, row) => {
        acc.draft += row.counts.draft;
        acc.published += row.counts.published;
        acc.closed += row.counts.closed;
        acc.submitted += row.counts.submitted;
        return acc;
      },
      { draft: 0, published: 0, closed: 0, submitted: 0 },
    );
  }, [data.assessmentTotals, courseRows]);

  if (query.isLoading) {
    return (
      <div className="space-y-6">
        <TeacherPageHeader eyebrow="Teacher workspace" title="Today at a glance" />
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

  if (query.isError) {
    return (
      <>
        <TeacherPageHeader eyebrow="Teacher workspace" title="Dashboard" />
        <Card className="mt-6">
          <ErrorState message="We could not load your workspace." onRetry={query.refetch} />
        </Card>
      </>
    );
  }

  const assessmentTotal = totalAssessments(assessmentTotals);
  const submittedPct = assessmentTotal ? (assessmentTotals.submitted / assessmentTotal) * 100 : 0;
  const assessmentSegments = ['draft', 'published', 'closed', 'submitted'].map((key) => ({
    label: STATUS_LABELS[key],
    value: assessmentTotals[key] ?? 0,
    color: STATUS_COLORS[key],
  }));

  const recentArcRows = recentAttendance.map((row) => {
    const pct = row.marked > 0 ? (row.present / row.marked) * 100 : 0;
    return {
      key: row.id,
      label: row.courseCode || row.courseTitle || 'Class',
      meta: `${displayDate(row.dateKey)} · ${periodLabel(row.period)} · ${statusLabel(row.status)}`,
      value: pct,
      raw: `${row.present}/${row.marked}`,
      color: row.status === 'finalized' ? C.teal : C.gold,
    };
  });

  const sheetStatuses = recentAttendance.reduce(
    (acc, row) => {
      const key = row.status === 'finalized' ? 'Finalized' : 'Draft';
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    },
    { Finalized: 0, Draft: 0 },
  );
  const sheetFan = [
    { label: 'Finalized', value: sheetStatuses.Finalized, color: C.teal },
    { label: 'Draft', value: sheetStatuses.Draft, color: C.gold },
  ].filter((row) => row.value > 0);

  const treemapData = courseRows
    .filter((row) => row.students > 0)
    .map((row) => ({ label: row.code, value: row.students }));

  const bubblePoints = courseRows.map((row) => ({
    label: row.code,
    x: row.students,
    y: row.assessments,
    size: row.credits || 1,
    meta: row.credits ? `${row.credits} credit hours` : 'Credit hours not set',
    color: C.cobalt,
  }));

  const pipelineData = courseRows.map((row) => ({
    short: row.short,
    title: row.title,
    draft: row.counts.draft,
    published: row.counts.published,
    closed: row.counts.closed,
    submitted: row.counts.submitted,
  }));

  return (
    <div className="space-y-6">
      <TeacherPageHeader
        eyebrow="Teacher workspace"
        title="Today at a glance"
        subtitle={`${formatEthiopian(new Date(), { time: true })} · Figures come from the classes the registrar assigned to you.`}
        actions={
          <Link
            to="/teacher/classes"
            className="focus-ring inline-flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-white px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink/25 hover:bg-paper-2"
          >
            <BookOpen className="h-4 w-4" />
            My classes
          </Link>
        }
      />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={BookOpen} label="Active classes" value={number(summary.classes)} hint="Assigned to you" tone="indigo" />
        <StatCard icon={Users} label="Students" value={number(summary.students)} hint="Registered across your classes" tone="emerald" />
        <StatCard
          icon={ClipboardCheck}
          label="Attendance drafts"
          value={number(summary.attendanceDrafts)}
          hint="Waiting to be finalized"
          tone="amber"
        />
        <StatCard
          icon={ClipboardList}
          label="Marks to submit"
          value={number(summary.gradesAwaitingSubmission)}
          hint={`${number(summary.drafts)} draft assessment${summary.drafts === 1 ? '' : 's'} · ${number(summary.submitted)} submitted`}
          tone="violet"
        />
      </section>

      {!courses.length ? (
        <Card>
          <EmptyState
            icon={GraduationCap}
            title="No active classes"
            message="You have no classes open for teaching right now. Completed classes remain available under My classes."
          />
        </Card>
      ) : (
        <>
          {/* Row 1 — hero hybrid + assessment mix */}
          <section className="grid gap-5 lg:grid-cols-12">
            <ChartCard
              className="lg:col-span-12 xl:col-span-8"
              title="Class performance & enrollment"
              subtitle="Enrolled students (bars) against assessments recorded (line) for each class."
              icon={TrendingUp}
              action={
                <div className="hidden items-center gap-3 text-[11px] font-medium text-muted sm:flex">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: C.cobalt }} />
                    Students
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: C.gold }} />
                    Assessments
                  </span>
                </div>
              }
              bodyClassName="pt-4"
            >
              <div className="h-[290px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={courseRows} margin={{ top: 8, right: 4, left: -16, bottom: 4 }} barGap={4}>
                    <CartesianGrid stroke={gridStroke} vertical={false} />
                    <XAxis dataKey="short" tick={axisTick} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={48} />
                    <YAxis yAxisId="left" allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={44} />
                    <YAxis yAxisId="right" orientation="right" allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={32} />
                    <RechartsTooltip
                      cursor={tooltipCursorLine}
                      content={
                        <ChartTooltip
                          labelFormatter={(label, payload) => payload?.[0]?.payload?.title || label}
                          formatValue={(v) => number(v)}
                        />
                      }
                    />
                    <Bar
                      yAxisId="left"
                      dataKey="students"
                      name="Enrolled students"
                      fill={C.cobalt}
                      radius={[5, 5, 0, 0]}
                      maxBarSize={30}
                      isAnimationActive={!reduceMotion}
                      animationDuration={800}
                    />
                    <Line
                      yAxisId="right"
                      type="monotone"
                      dataKey="assessments"
                      name="Assessments"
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
            </ChartCard>

            <ChartCard
              className="lg:col-span-12 xl:col-span-4"
              title="Assessment status"
              subtitle="Every assessment across your classes by workflow state."
              icon={PieIcon}
              bodyClassName="flex flex-col justify-between gap-4 pt-4"
            >
              {assessmentTotal ? (
                <>
                  <DonutChart
                    data={assessmentSegments}
                    centerValue={number(assessmentTotal)}
                    centerLabel="assessments"
                    formatValue={(v) => number(v)}
                    size={190}
                    thickness={24}
                  />
                  <LegendRows
                    columns={1}
                    formatValue={(v) => number(v)}
                    items={assessmentSegments.map((s) => ({
                      label: s.label,
                      value: s.value,
                      color: s.color,
                      share: assessmentTotal ? Math.round((s.value / assessmentTotal) * 100) : 0,
                    }))}
                  />
                </>
              ) : (
                <ChartEmpty message="Assessments will appear here once you create them for a class." height={270} />
              )}
            </ChartCard>
          </section>

          {/* Row 2 — treemap, bubble, submission gauge */}
          <section className="grid gap-5 md:grid-cols-2 xl:grid-cols-12">
            <ChartCard
              className="xl:col-span-4"
              title="Class size"
              subtitle="Where your enrolled students sit, by class area."
              icon={Layers3}
              bodyClassName="flex flex-col justify-center"
            >
              {treemapData.length ? (
                <TreemapChart data={treemapData} formatValue={(v) => `${number(v)} students`} />
              ) : (
                <ChartEmpty message="No enrolled students recorded for these classes yet." height={230} />
              )}
            </ChartCard>

            <ChartCard
              className="xl:col-span-4"
              title="Enrollment vs assessments"
              subtitle="Each bubble is a class; size reflects its credit hours."
              icon={BookOpen}
              bodyClassName="flex flex-col justify-center"
            >
              {bubblePoints.length ? (
                <BubbleChart
                  points={bubblePoints}
                  xLabel="students"
                  yLabel="assessments"
                  formatX={(v) => number(v)}
                  formatY={(v) => number(v)}
                />
              ) : (
                <ChartEmpty message="No class data recorded yet." height={230} />
              )}
            </ChartCard>

            <ChartCard
              className="md:col-span-2 xl:col-span-4"
              title="Submission progress"
              subtitle="Share of all assessments that have been submitted."
              icon={Gauge}
              bodyClassName="flex flex-col items-center justify-between gap-3"
            >
              <RadialGauge
                value={submittedPct}
                displayValue={`${Math.round(submittedPct)}%`}
                label="assessments submitted"
                sublabel={`${number(assessmentTotals.submitted)} of ${number(assessmentTotal)} total`}
                size={196}
                thickness={13}
                color={C.teal}
              />
              <div className="grid w-full grid-cols-3 gap-3 border-t border-line/80 pt-4">
                {[
                  { label: 'Draft', value: number(assessmentTotals.draft) },
                  { label: 'Published', value: number(assessmentTotals.published) },
                  { label: 'Closed', value: number(assessmentTotals.closed) },
                ].map((item) => (
                  <div key={item.label} className="text-center">
                    <p className="tabular font-mono text-[15px] font-semibold text-ink">{item.value}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                  </div>
                ))}
              </div>
            </ChartCard>
          </section>

          {/* Row 3 — per-class pipeline + recent attendance arcs */}
          <section className="grid gap-5 lg:grid-cols-12">
            <ChartCard
              className="lg:col-span-12 xl:col-span-7"
              title="Assessment pipeline by class"
              subtitle="Draft, published, closed and submitted assessments stacked per class."
              icon={ClipboardList}
              action={
                <div className="hidden flex-wrap items-center gap-3 text-[11px] font-medium text-muted md:flex">
                  {['draft', 'published', 'closed', 'submitted'].map((key) => (
                    <span key={key} className="flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[key] }} />
                      {STATUS_LABELS[key]}
                    </span>
                  ))}
                </div>
              }
              bodyClassName="pt-4"
            >
              {courseRows.some((row) => row.assessments > 0) ? (
                <div className="h-[264px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={pipelineData} margin={{ top: 8, right: 4, left: -16, bottom: 4 }} barCategoryGap="28%">
                      <CartesianGrid stroke={gridStroke} vertical={false} />
                      <XAxis dataKey="short" tick={axisTick} axisLine={false} tickLine={false} interval={0} angle={-18} textAnchor="end" height={48} />
                      <YAxis allowDecimals={false} tick={axisTick} axisLine={false} tickLine={false} width={44} />
                      <RechartsTooltip
                        cursor={tooltipCursor}
                        content={
                          <ChartTooltip
                            labelFormatter={(label, payload) => payload?.[0]?.payload?.title || label}
                            formatValue={(v) => number(v)}
                            hideZero
                          />
                        }
                      />
                      {['draft', 'published', 'closed', 'submitted'].map((key, index) => (
                        <Bar
                          key={key}
                          dataKey={key}
                          stackId="assessments"
                          name={STATUS_LABELS[key]}
                          fill={STATUS_COLORS[key]}
                          radius={index === 3 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                          maxBarSize={34}
                          isAnimationActive={!reduceMotion}
                          animationDuration={700 + index * 120}
                        />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <ChartEmpty message="No assessments have been created for your classes yet." height={264} />
              )}
            </ChartCard>

            <ChartCard
              className="lg:col-span-12 xl:col-span-5"
              title="Recent attendance"
              subtitle="Present share of marked students on each recent sheet."
              icon={CalendarCheck}
              action={
                <Link
                  to="/teacher/attendance"
                  className="focus-ring inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11.5px] font-semibold text-brand-700 transition-colors hover:bg-brand-50"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              }
            >
              {recentArcRows.length ? (
                <RadialBars
                  data={recentArcRows}
                  formatValue={(pct, d) => `${d.raw} · ${Math.round(pct)}%`}
                />
              ) : (
                <ChartEmpty message="Open a class to start an attendance sheet." height={230} />
              )}
            </ChartCard>
          </section>

          {/* Row 4 — class list + recent sheet status */}
          <section className="grid gap-5 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader
                title="My classes"
                subtitle="Open a class to mark attendance, enter marks or share a note."
                icon={BookOpen}
                action={<span className="tabular font-mono text-[11px] text-muted">{number(courses.length)} classes</span>}
              />
              <CardBody className="space-y-2.5">
                {courses.map((course) => {
                  const counts = assessmentCounts(course);
                  const total = totalAssessments(counts);
                  return (
                    <Link
                      key={course.id}
                      to={`/teacher/classes/${course.id}`}
                      className="focus-ring group flex flex-col gap-3 rounded-[14px] border border-line bg-paper-2/50 px-4 py-3.5 transition-colors hover:border-line-strong hover:bg-paper-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-[13.5px] font-semibold text-ink">{classTitle(course)}</p>
                          <Badge tone={course.status === 'completed' ? 'neutral' : 'brand'}>{statusLabel(course.status)}</Badge>
                          {course.assessmentMode === 'competency' ? <Badge tone="warning">Competency</Badge> : null}
                        </div>
                        <p className="mt-1 truncate text-xs text-muted">{classMeta(course)}</p>
                        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-muted" />
                            {number(course.studentCount ?? 0)} students
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <ClipboardList className="h-3.5 w-3.5 text-muted" />
                            {number(total)} assessment{total === 1 ? '' : 's'}
                          </span>
                          {course.attendanceDrafts ? (
                            <span className="inline-flex items-center gap-1.5 text-gold-600">
                              <Clock3 className="h-3.5 w-3.5" />
                              {number(course.attendanceDrafts)} draft{course.attendanceDrafts === 1 ? '' : 's'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                      <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted transition-colors group-hover:text-ink sm:block" />
                    </Link>
                  );
                })}
              </CardBody>
            </Card>

            <ChartCard
              className="lg:col-span-4"
              title="Recent sheets by status"
              subtitle="Finalized sheets are locked; drafts can still change."
              icon={ClipboardCheck}
              bodyClassName="flex flex-col justify-center gap-2"
            >
              {sheetFan.length ? (
                <PolarFan
                  data={sheetFan}
                  centerValue={number(recentAttendance.length)}
                  centerLabel="recent sheets"
                  formatValue={(v) => number(v)}
                  columns={1}
                />
              ) : (
                <ChartEmpty message="No attendance sheets recorded yet." height={230} />
              )}
            </ChartCard>
          </section>
        </>
      )}
    </div>
  );
}
