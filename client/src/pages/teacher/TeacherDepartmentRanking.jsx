import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Medal,
  TrendingDown,
  TrendingUp,
  Trophy,
  Users,
  AlertCircle,
} from 'lucide-react';
import { api, errorMessage } from '../../lib/api';
import TeacherPageHeader from '../../components/teacher/TeacherPageHeader';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Card, { CardBody, CardHeader } from '../../components/ui/Card';
import ExportMenu from '../../components/ui/ExportMenu';
import FilterTabs from '../../components/ui/FilterTabs';
import SearchInput from '../../components/ui/SearchInput';
import StatCard from '../../components/ui/StatCard';
import { EmptyState } from '../../components/ui/StatePanel';
import { SkeletonRows } from '../../components/ui/Skeleton';

function rankBadge(rank) {
  if (rank === 1) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 font-mono text-xs font-bold text-amber-800 ring-1 ring-amber-300">
        <Trophy className="h-3.5 w-3.5 text-amber-600" /> 1st
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 font-mono text-xs font-bold text-slate-800 ring-1 ring-slate-300">
        <Medal className="h-3.5 w-3.5 text-slate-600" /> 2nd
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 font-mono text-xs font-bold text-orange-800 ring-1 ring-orange-300">
        <Award className="h-3.5 w-3.5 text-orange-600" /> 3rd
      </span>
    );
  }
  return <span className="font-mono text-xs font-bold text-slate-600">#{rank}</span>;
}

export default function TeacherDepartmentRanking() {
  const [departmentId, setDepartmentId] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [term, setTerm] = useState('');
  const [program, setProgram] = useState('');
  const [level, setLevel] = useState('');
  const [batch, setBatch] = useState('');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');

  const deptQuery = useQuery({
    queryKey: ['teacher', 'ranking-departments'],
    queryFn: async () => (await api.get('/teacher/department-ranking/departments')).data.departments,
  });

  const departments = useMemo(() => deptQuery.data || [], [deptQuery.data]);
  const activeDepartmentId =
    departmentId && departments.some((d) => d.id === departmentId)
      ? departmentId
      : departments[0]?.id || '';

  const rankingParams = {
    departmentId: activeDepartmentId || undefined,
    academicYear: academicYear || undefined,
    term: term || undefined,
    program: program || undefined,
    level: level || undefined,
    batch: batch || undefined,
    category: category || undefined,
    search: search || undefined,
  };

  const rankingQuery = useQuery({
    queryKey: ['teacher', 'department-ranking', rankingParams],
    queryFn: async () => (await api.get('/teacher/department-ranking', { params: rankingParams })).data,
    enabled: Boolean(activeDepartmentId),
  });

  const data = rankingQuery.data;
  const stats = data?.stats || {};
  const filters = data?.filters || { academicYears: [], terms: [], programs: [], levels: [], batches: [] };
  const ranked = data?.ranked || [];
  const incomplete = data?.incomplete || [];

  const deptTabs = departments.map((d) => ({ key: d.id, label: d.name }));

  const resetSubFilters = () => {
    setProgram('');
    setLevel('');
    setBatch('');
    setTerm('');
  };

  return (
    <div className="space-y-6">
      <TeacherPageHeader
        eyebrow="Academic Performance"
        title="Department Ranking"
        subtitle="Official department-wide student academic ranking calculated from published final course results using credit-hour-weighted averages."
        actions={
          activeDepartmentId ? (
            <ExportMenu
              basePath="/teacher/department-ranking/export"
              params={rankingParams}
              filenamePrefix={`department-ranking-${data?.selectedDepartment?.code || 'dept'}`}
            />
          ) : null
        }
      />

      {deptQuery.isLoading ? (
        <SkeletonRows rows={4} />
      ) : !departments.length ? (
        <EmptyState
          icon={Trophy}
          title="No assigned departments"
          message="You do not currently have any authorized departments assigned in your teacher workspace."
        />
      ) : (
        <>
          <FilterTabs
            tabs={deptTabs}
            value={activeDepartmentId}
            onChange={(val) => {
              setDepartmentId(val);
              resetSubFilters();
            }}
            label="Departments"
          />

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatCard icon={Users} label="Total Students" value={stats.totalStudents ?? 0} tone="indigo" />
            <StatCard icon={CheckCircle2} label="Published / Ranked" value={stats.rankedCount ?? 0} tone="emerald" />
            <StatCard icon={TrendingUp} label="Highest Avg" value={stats.highestAverage ?? '—'} tone="amber" />
            <StatCard icon={Trophy} label="Department Avg" value={stats.departmentAverage ?? '—'} tone="violet" />
            <StatCard icon={TrendingDown} label="Lowest Avg" value={stats.lowestAverage ?? '—'} tone="sky" />
            <StatCard icon={AlertCircle} label="Incomplete" value={stats.incompleteCount ?? 0} tone={stats.incompleteCount ? 'rose' : 'sky'} />
          </div>

          <Card>
            <CardBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                <div className="xl:col-span-2">
                  <SearchInput value={search} onChange={setSearch} placeholder="Search name or student ID…" />
                </div>
                <select
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700"
                >
                  <option value="">All Academic Years</option>
                  {filters.academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.label}
                    </option>
                  ))}
                </select>
                <select
                  value={term}
                  onChange={(e) => setTerm(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700"
                >
                  <option value="">All Terms</option>
                  {filters.terms.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <select
                  value={program}
                  onChange={(e) => setProgram(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700"
                >
                  <option value="">All Programmes</option>
                  {filters.programs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={level}
                  onChange={(e) => setLevel(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700"
                >
                  <option value="">All Levels</option>
                  {filters.levels.map((l) => (
                    <option key={l} value={l}>
                      Level {l}
                    </option>
                  ))}
                </select>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-700"
                >
                  <option value="">Regular & Extension</option>
                  <option value="regular">Regular</option>
                  <option value="extension">Extension</option>
                </select>
              </div>

              {filters.batches.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-500">Batch:</span>
                  <button
                    type="button"
                    onClick={() => setBatch('')}
                    className={`rounded-lg px-2.5 py-1 font-medium ${!batch ? 'brand-gradient text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                  >
                    All
                  </button>
                  {filters.batches.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBatch(b.id)}
                      className={`rounded-lg px-2.5 py-1 font-medium ${batch === b.id ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
                    >
                      {b.code}
                    </button>
                  ))}
                </div>
              ) : null}

              {rankingQuery.isError ? (
                <Alert tone="danger">{errorMessage(rankingQuery.error, 'Could not load department ranking.')}</Alert>
              ) : rankingQuery.isLoading ? (
                <SkeletonRows rows={6} />
              ) : !ranked.length ? (
                <EmptyState
                  icon={Trophy}
                  title="No published results yet"
                  message="Only official published course results enter the department ranking. Draft, submitted, and unapproved results are excluded."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-3">Rank</th>
                        <th className="py-3 pr-3">Student ID</th>
                        <th className="py-3 pr-3">Student Name</th>
                        <th className="py-3 pr-3">Programme</th>
                        <th className="py-3 pr-3">Level</th>
                        <th className="py-3 pr-3">Batch</th>
                        <th className="py-3 pr-3 text-right">Courses</th>
                        <th className="py-3 pr-3 text-right">Credits</th>
                        <th className="py-3 pr-3 text-right">Weighted Avg</th>
                        <th className="py-3 text-right">GPA</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ranked.map((row) => (
                        <tr
                          key={row.studentId}
                          className={
                            row.rank === 1
                              ? 'bg-amber-50/70'
                              : row.rank === 2
                                ? 'bg-slate-100/70'
                                : row.rank === 3
                                  ? 'bg-orange-50/60'
                                  : 'hover:bg-slate-50'
                          }
                        >
                          <td className="py-3 pr-3">{rankBadge(row.rank)}</td>
                          <td className="py-3 pr-3 font-mono text-xs font-semibold text-slate-700">{row.studentNumber}</td>
                          <td className="py-3 pr-3">
                            <Link
                              to={`/teacher/students/${row.studentId}`}
                              className="font-semibold text-slate-900 hover:text-brand-700"
                            >
                              {row.studentName}
                            </Link>
                          </td>
                          <td className="py-3 pr-3 text-xs text-slate-600">{row.program}</td>
                          <td className="py-3 pr-3 text-xs text-slate-600">{row.level ? `L${row.level}` : '—'}</td>
                          <td className="py-3 pr-3 text-xs text-slate-600">{row.batch || '—'}</td>
                          <td className="py-3 pr-3 text-right font-mono text-xs">{row.completedCourses}</td>
                          <td className="py-3 pr-3 text-right font-mono text-xs">{row.totalCredits}</td>
                          <td className="py-3 pr-3 text-right font-mono text-sm font-bold text-brand-700">
                            {row.overallAverage !== null ? row.overallAverage.toFixed(2) : '—'}
                          </td>
                          <td className="py-3 text-right font-mono text-sm font-semibold text-slate-800">
                            {row.gpa !== null ? row.gpa.toFixed(2) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>

          {incomplete.length > 0 && (
            <Card>
              <CardHeader
                title={`Incomplete Student Records (${incomplete.length})`}
                subtitle="These students have no published final course results for the selected filters and are excluded from official ranking."
              />
              <CardBody className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 font-semibold uppercase text-slate-500">
                      <th className="py-2 pr-3">Student ID</th>
                      <th className="py-2 pr-3">Student Name</th>
                      <th className="py-2 pr-3">Programme</th>
                      <th className="py-2 pr-3">Level</th>
                      <th className="py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {incomplete.map((s) => (
                      <tr key={s.studentId}>
                        <td className="py-2 pr-3 font-mono text-slate-600">{s.studentNumber}</td>
                        <td className="py-2 pr-3 font-medium text-slate-800">{s.studentName}</td>
                        <td className="py-2 pr-3 text-slate-500">{s.program}</td>
                        <td className="py-2 pr-3 text-slate-500">{s.level ? `L${s.level}` : '—'}</td>
                        <td className="py-2">
                          <Badge tone="warning">Incomplete</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardBody>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
