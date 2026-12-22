import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  CircleCheck,
  FileCheck2,
  Gauge,
  RotateCcw,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import { api } from '../../lib/api';
import { REGISTRAR } from '../../lib/registrar';
import { ErrorState } from '../../components/ui/StatePanel';
import { SkeletonCard } from '../../components/ui/Skeleton';
import Card, { CardBody, CardHeader } from '../../components/ui/Card';
import PageHeader from '../../components/ui/PageHeader';
import StatCard from '../../components/ui/StatCard';

const GRADE_ORDER = {
  'A+': 0,
  A: 1,
  'A-': 2,
  'B+': 3,
  B: 4,
  'B-': 5,
  'C+': 6,
  C: 7,
  'C-': 8,
  'D+': 9,
  D: 10,
  'D-': 11,
  F: 12,
};

const gradeColor = (letter) => {
  if (letter?.startsWith('A')) return '#2563eb';
  if (letter?.startsWith('B')) return '#10b981';
  if (letter?.startsWith('C')) return '#f59e0b';
  if (letter?.startsWith('D')) return '#8b5cf6';
  return '#f43f5e';
};

const mark = (value) => (value === null || value === undefined ? '—' : Number(value).toFixed(1));
const pass = (value) => (value === null || value === undefined ? '—' : `${Number(value).toFixed(1)}%`);

const filterClass =
  'focus-ring h-11 w-full rounded-[12px] border border-line-strong bg-white px-3 text-sm text-ink outline-none transition hover:border-brand-300 focus:border-brand-400 focus:ring-4 focus:ring-brand-100';

function Filter({ label, value, onChange, children }) {
  return (
    <label className="min-w-0">
      <span className="mb-1.5 block text-xs font-semibold text-ink-soft">{label}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)} className={filterClass}>
        {children}
      </select>
    </label>
  );
}

function GradeDistribution({ rows = [] }) {
  const ordered = useMemo(
    () => [...rows].sort((a, b) => (GRADE_ORDER[a.letter] ?? 99) - (GRADE_ORDER[b.letter] ?? 99)),
    [rows],
  );
  const peak = Math.max(1, ...ordered.map((row) => row.count));

  if (!ordered.length) {
    return <p className="py-14 text-center text-sm text-muted">Publish final grades to see the distribution.</p>;
  }

  return (
    <div>
      <div className="flex h-56 items-end gap-2 border-b border-line pb-0">
        {ordered.map((row) => (
          <div key={row.letter} className="group flex min-w-0 flex-1 flex-col items-center justify-end gap-2">
            <span className="tabular text-xs font-bold text-ink-soft">{row.count}</span>
            <div
              className="w-full max-w-12 rounded-t-[8px] transition-[height] duration-700 motion-reduce:transition-none"
              style={{
                height: `${Math.max(8, (row.count / peak) * 170)}px`,
                background: `linear-gradient(180deg, ${gradeColor(row.letter)} 0%, ${gradeColor(row.letter)}b3 100%)`,
              }}
              title={`${row.letter}: ${row.count} result${row.count === 1 ? '' : 's'}`}
            />
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        {ordered.map((row) => (
          <div key={row.letter} className="min-w-0 flex-1 text-center text-sm font-bold" style={{ color: gradeColor(row.letter) }}>
            {row.letter}
          </div>
        ))}
      </div>
    </div>
  );
}

function TopStudents({ rows = [] }) {
  if (!rows.length) {
    return <p className="py-10 text-sm text-white/80">No published marks yet.</p>;
  }
  const [first, ...rest] = rows;

  return (
    <div>
      <div className="rounded-[18px] border border-white/20 bg-white/12 p-4 backdrop-blur-sm">
        <p className="flex items-center gap-2 text-[11px] font-semibold text-blue-100">
          <Trophy className="h-3.5 w-3.5 text-amber-300" />
          Highest average
        </p>
        <p className="mt-2 text-xl font-extrabold leading-tight text-white">{first.name}</p>
        <p className="mt-0.5 text-xs text-blue-100">{first.studentNumber} · {first.programme}</p>
        <div className="mt-3 flex items-end justify-between gap-2">
          <p className="tabular text-5xl font-extrabold leading-none tracking-[-0.05em] text-white">{mark(first.averageMark)}</p>
          <p className="pb-1 text-right text-[11px] text-blue-100">
            {first.resultCount} published result{first.resultCount === 1 ? '' : 's'}
          </p>
        </div>
      </div>
      <div className="mt-3 space-y-1">
        {rest.map((row, index) => (
          <div key={row.id} className="flex items-center gap-3 rounded-[12px] px-2.5 py-2.5 transition hover:bg-white/10">
            <span className="tabular flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/15 text-[11px] font-bold text-white">
              {index + 2}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-white">{row.name}</span>
            <span className="tabular text-sm font-bold text-white">{mark(row.averageMark)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function PerformanceRow({ row, index }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-line py-3 last:border-0 sm:grid-cols-[minmax(0,1fr)_5rem_5rem_5rem]">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="tabular text-xs font-semibold text-muted">{String(index + 1).padStart(2, '0')}</span>
          <p className="truncate text-sm font-semibold text-ink">{row.name}</p>
          {row.code ? <span className="text-xs text-muted">{row.code}</span> : null}
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-50">
          <div
            className="h-full rounded-full brand-gradient"
            style={{ width: `${Math.max(2, Number(row.averageMark) || 0)}%` }}
          />
        </div>
      </div>
      <span className="tabular text-right text-sm font-bold text-ink sm:text-left">{mark(row.averageMark)}</span>
      <span className="tabular hidden text-sm text-ink-soft sm:block">{pass(row.passRate)}</span>
      <span className="tabular hidden text-sm text-ink-soft sm:block">{row.studentCount}</span>
    </div>
  );
}

export default function RegistrarAnalytics() {
  const [filters, setFilters] = useState({ academicYear: '', department: '', program: '', batch: '', category: '' });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['registrar', 'analytics', filters],
    queryFn: async () => {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      return (await api.get(`${REGISTRAR}/analytics`, { params })).data;
    },
  });

  const options = data?.filters || {};
  const programmes = (options.programs || []).filter(
    (row) => !filters.department || row.department === filters.department,
  );
  const batches = (options.batches || []).filter(
    (row) =>
      (!filters.department || programmes.some((program) => program.id === row.program))
      && (!filters.program || row.program === filters.program),
  );
  const overview = data?.overview || {};
  const hasResults = (overview.resultCount || 0) > 0;

  const setFilter = (key, value) => {
    setFilters((current) => {
      const next = { ...current, [key]: value };
      if (key === 'department') {
        next.program = '';
        next.batch = '';
      }
      if (key === 'program') next.batch = '';
      return next;
    });
  };

  const reset = () => setFilters({ academicYear: '', department: '', program: '', batch: '', category: '' });

  return (
    <div className="mx-auto max-w-[1200px] space-y-7 pb-8">
      <PageHeader
        eyebrow="Academic performance"
        title="Where the marks are moving"
        subtitle="Published results across departments, programmes and intakes. Use the filters to follow one cohort or compare the whole college."
        icon={BarChart3}
        tone="violet"
      />

      <Card>
        <CardBody className="py-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Filter label="Academic year" value={filters.academicYear} onChange={(value) => setFilter('academicYear', value)}>
              <option value="">All years</option>
              {(options.academicYears || []).map((row) => (
                <option key={row.id} value={row.id}>{row.label}{row.isCurrent ? ' (current)' : ''}</option>
              ))}
            </Filter>
            <Filter label="Department" value={filters.department} onChange={(value) => setFilter('department', value)}>
              <option value="">All departments</option>
              {(options.departments || []).map((row) => (
                <option key={row.id} value={row.id}>{row.code} · {row.name}</option>
              ))}
            </Filter>
            <Filter label="Programme" value={filters.program} onChange={(value) => setFilter('program', value)}>
              <option value="">All programmes</option>
              {programmes.map((row) => (
                <option key={row.id} value={row.id}>{row.code} · {row.name}</option>
              ))}
            </Filter>
            <Filter label="Batch" value={filters.batch} onChange={(value) => setFilter('batch', value)}>
              <option value="">All batches</option>
              {batches.map((row) => (
                <option key={row.id} value={row.id}>{row.code} · {row.name}</option>
              ))}
            </Filter>
            <div className="flex items-end gap-2">
              <Filter label="Stream" value={filters.category} onChange={(value) => setFilter('category', value)}>
                <option value="">Both streams</option>
                <option value="regular">Regular</option>
                <option value="extension">Extension</option>
              </Filter>
              <button
                type="button"
                onClick={reset}
                aria-label="Clear filters"
                title="Clear filters"
                className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-line-strong bg-white text-ink-soft transition hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          </div>
        </CardBody>
      </Card>

      {error ? (
        <Card>
          <CardBody>
            <ErrorState message={error?.response?.data?.message || 'The performance view could not be loaded.'} onRetry={refetch} />
          </CardBody>
        </Card>
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
        </div>
      ) : !hasResults ? (
        <Card>
          <CardBody className="py-16 text-center">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-50 text-brand-600">
              <BarChart3 className="h-6 w-6" />
            </span>
            <p className="mt-4 text-xl font-bold text-ink">No published results match this view.</p>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-soft">
              Clear a filter, or publish approved results from the results workspace to begin measuring performance.
            </p>
            <button
              type="button"
              onClick={reset}
              className="focus-ring mt-5 inline-flex items-center gap-2 rounded-[12px] brand-gradient px-4 py-2.5 text-sm font-semibold text-white shadow-[0_12px_24px_-14px_rgba(37,99,235,0.85)]"
            >
              <RotateCcw className="h-4 w-4" />
              Clear all filters
            </button>
          </CardBody>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard icon={FileCheck2} label="Published results" value={overview.resultCount} hint="Final grades only" tone="indigo" />
            <StatCard icon={Users} label="Students assessed" value={overview.studentCount} hint="Distinct students" tone="sky" />
            <StatCard icon={Gauge} label="Average mark" value={mark(overview.averageMark)} hint="Out of 100" tone="emerald" />
            <StatCard icon={CircleCheck} label="Pass rate" value={pass(overview.passRate)} hint="Passed results" tone="amber" />
            <StatCard
              icon={TrendingUp}
              label="Mark range"
              value={`${mark(overview.lowestMark)}–${mark(overview.highestMark)}`}
              hint="Lowest to highest"
              tone="violet"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader
                title="Grade distribution"
                subtitle="How final letter grades are spread across the filtered results."
                icon={BarChart3}
              />
              <CardBody>
                <GradeDistribution rows={data.byGrade} />
              </CardBody>
            </Card>
            <section className="brand-gradient relative overflow-hidden rounded-[22px] px-5 py-6 text-white shadow-[0_22px_44px_-24px_rgba(37,99,235,0.85)] sm:px-6">
              <svg className="pointer-events-none absolute -right-8 -top-8 h-44 w-44 opacity-25" viewBox="0 0 180 180" fill="none" aria-hidden="true">
                <circle cx="130" cy="50" r="76" fill="#ffffff" />
                <circle cx="50" cy="150" r="54" fill="#c4b5fd" />
              </svg>
              <div className="relative">
                <p className="flex items-center gap-2 text-[15.5px] font-bold">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
                    <Trophy className="h-[18px] w-[18px] text-amber-300" />
                  </span>
                  Leading students
                </p>
                <p className="mt-1 text-xs text-blue-100">Ranked by average published mark.</p>
                <div className="mt-5">
                  <TopStudents rows={data.topStudents} />
                </div>
              </div>
            </section>
          </div>

          <Card>
            <CardHeader
              title="Department ledger"
              subtitle="Average mark, pass rate and assessed students. A short bar means there is room to lift the mark."
              icon={Users}
            />
            <CardBody>
              <div className="hidden grid-cols-[minmax(0,1fr)_5rem_5rem_5rem] gap-4 pb-2 text-[11px] font-semibold text-muted sm:grid">
                <span>Department</span>
                <span>Average</span>
                <span>Pass rate</span>
                <span>Students</span>
              </div>
              {(data.byDepartment || []).map((row, index) => (
                <PerformanceRow key={row.id || row.name} row={row} index={index} />
              ))}
              {!data.byDepartment?.length ? <p className="py-8 text-center text-sm text-muted">No department has a published mark in this view.</p> : null}
            </CardBody>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Programme performance" subtitle="Highest averages first." icon={BarChart3} />
              <CardBody>
                {(data.byProgram || []).map((row, index) => (
                  <PerformanceRow key={row.id || row.name} row={row} index={index} />
                ))}
                {!data.byProgram?.length ? <p className="py-8 text-center text-sm text-muted">No programme has a published mark in this view.</p> : null}
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Batch performance" subtitle="Compare intakes without losing the programme context." icon={Users} />
              <CardBody>
                {(data.byBatch || []).map((row, index) => (
                  <PerformanceRow key={row.id || row.name} row={row} index={index} />
                ))}
                {!data.byBatch?.length ? <p className="py-8 text-center text-sm text-muted">No batch has a published mark in this view.</p> : null}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Average by term" subtitle="The ten terms with the most published results." icon={TrendingUp} />
            <CardBody>
              <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                {(data.byTerm || []).map((row) => (
                  <div key={row.term} className="grid grid-cols-[7rem_minmax(0,1fr)_3rem] items-center gap-3">
                    <span className="truncate text-sm text-ink-soft" title={row.term}>{row.term}</span>
                    <div className="h-2 overflow-hidden rounded-full bg-amber-100/70">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(2, Number(row.averageMark) || 0)}%`,
                          background: 'linear-gradient(90deg, #fbbf24, #f59e0b)',
                        }}
                      />
                    </div>
                    <span className="tabular text-right text-sm font-bold text-ink">{mark(row.averageMark)}</span>
                  </div>
                ))}
                {!data.byTerm?.length ? <p className="text-sm text-muted">No term has enough published results yet.</p> : null}
              </div>
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}
