import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  FileQuestion,
  HelpCircle,
  Link2,
  Play,
  Plus,
  RotateCcw,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { QUIZ_STATUS_META, formatQuizDateTime, quizStudentFullUrl } from '../../lib/quiz';
import TeacherPageHeader from '../../components/teacher/TeacherPageHeader';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card, { CardBody } from '../../components/ui/Card';
import FilterTabs from '../../components/ui/FilterTabs';
import Pagination from '../../components/ui/Pagination';
import SearchInput from '../../components/ui/SearchInput';
import StatCard from '../../components/ui/StatCard';
import { EmptyState } from '../../components/ui/StatePanel';
import { SkeletonRows } from '../../components/ui/Skeleton';

export default function TeacherQuizzes() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('all');
  const [search, setSearch] = useState('');
  const [assignmentId, setAssignmentId] = useState('');
  const [academicYear, setAcademicYear] = useState('');
  const [program, setProgram] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(12);

  const optionsQuery = useQuery({
    queryKey: ['teacher', 'quiz-options'],
    queryFn: async () => (await api.get('/teacher/quizzes/options')).data,
  });

  const query = useQuery({
    queryKey: ['teacher', 'quizzes', { tab, search, assignmentId, academicYear, program, page, limit }],
    queryFn: async () =>
      (
        await api.get('/teacher/quizzes', {
          params: {
            tab,
            search: search || undefined,
            assignmentId: assignmentId || undefined,
            academicYear: academicYear || undefined,
            program: program || undefined,
            page,
            limit,
          },
        })
      ).data,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quizzes'] });
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-options'] });
  };

  const actionMutation = useMutation({
    mutationFn: async ({ method = 'post', url }) => (await api[method](url)).data,
    onSuccess: (data) => {
      toast.success(data?.message || 'Quiz updated.');
      invalidate();
    },
    onError: (err) => toast.error(errorMessage(err, 'Action could not be completed.')),
  });

  const copyLink = async (quiz) => {
    const url = quizStudentFullUrl(quiz);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Student quiz link copied to clipboard.');
    } catch {
      toast.info(url);
    }
  };

  const stats = query.data?.stats || {};
  const quizzes = query.data?.quizzes || [];
  const pagination = query.data?.pagination || { page: 1, pages: 1, total: 0, limit };

  const tabs = useMemo(() => {
    const counts = query.data?.counts || {};
    return [
      { key: 'all', label: 'All Quizzes', count: counts.all ?? 0 },
      { key: 'draft', label: 'Drafts', count: counts.draft ?? 0, dot: 'bg-slate-400' },
      { key: 'scheduled', label: 'Scheduled', count: counts.scheduled ?? 0, dot: 'bg-amber-500' },
      { key: 'live', label: 'Live', count: counts.live ?? 0, dot: 'bg-emerald-500' },
      { key: 'completed', label: 'Completed', count: counts.completed ?? 0, dot: 'bg-brand-500' },
      { key: 'history', label: 'History', count: counts.history ?? 0 },
      { key: 'archived', label: 'Archived', count: counts.archived ?? 0 },
    ];
  }, [query.data?.counts]);

  const courses = optionsQuery.data?.courses || [];
  const academicYears = optionsQuery.data?.academicYears || [];
  const programs = optionsQuery.data?.programs || [];

  return (
    <div className="space-y-6">
      <TeacherPageHeader
        eyebrow="Online Examinations"
        title="Quizzes & Exams"
        subtitle="Create, schedule, monitor, and grade secure desktop-only online quizzes integrated with your course mark policies."
        actions={
          <Button onClick={() => navigate('/teacher/quizzes/new')}>
            <Plus className="h-4 w-4" />
            Create Quiz
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileQuestion} label="Total Quizzes" value={stats.total ?? 0} hint="Active & planned" tone="indigo" />
        <StatCard icon={Play} label="Live Now" value={stats.live ?? 0} hint="Open for students" tone="emerald" />
        <StatCard icon={Clock} label="Scheduled" value={stats.scheduled ?? 0} hint="Upcoming exams" tone="amber" />
        <StatCard icon={CheckCircle2} label="Completed Attempts" value={stats.totalAttempts ?? 0} hint="Graded automatically" tone="violet" />
      </div>

      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterTabs
              tabs={tabs}
              value={tab}
              onChange={(val) => {
                setTab(val);
                setPage(1);
              }}
            />
          </div>

          <div className="grid gap-3 md:grid-cols-4">
            <SearchInput
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(1);
              }}
              placeholder="Search quiz title…"
            />
            <select
              value={assignmentId}
              onChange={(e) => {
                setAssignmentId(e.target.value);
                setPage(1);
              }}
              className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">All course offerings</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {[c.courseCode, c.courseTitle, c.batch || c.category, c.term].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
            <select
              value={academicYear}
              onChange={(e) => {
                setAcademicYear(e.target.value);
                setPage(1);
              }}
              className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">All academic years</option>
              {academicYears.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.label}
                </option>
              ))}
            </select>
            <select
              value={program}
              onChange={(e) => {
                setProgram(e.target.value);
                setPage(1);
              }}
              className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700"
            >
              <option value="">All programmes</option>
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </select>
          </div>

          {query.isError ? (
            <Alert tone="danger">{errorMessage(query.error, 'Could not load quizzes.')}</Alert>
          ) : query.isLoading ? (
            <SkeletonRows rows={5} />
          ) : !quizzes.length ? (
            <EmptyState
              icon={HelpCircle}
              title="No quizzes found"
              message={tab === 'all' ? 'Create your first online quiz tied to an authorized course offering.' : 'No quizzes match the selected tab and filters.'}
              action={
                tab === 'all' ? (
                  <Button onClick={() => navigate('/teacher/quizzes/new')}>
                    <Plus className="h-4 w-4" /> Create Quiz
                  </Button>
                ) : null
              }
            />
          ) : (
            <div className="grid gap-4 lg:grid-cols-2">
              {quizzes.map((quiz) => {
                const statusMeta = QUIZ_STATUS_META[quiz.status] || QUIZ_STATUS_META.draft;
                return (
                  <div
                    key={quiz.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-300"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-brand-700">{quiz.courseCode}</span>
                            <span className="text-xs text-slate-400">·</span>
                            <span className="truncate text-xs text-slate-600">{quiz.courseTitle}</span>
                            {quiz.publicCode ? (
                              <code className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                                /quiz/{quiz.publicCode}
                              </code>
                            ) : null}
                          </div>
                          <Link
                            to={`/teacher/quizzes/${quiz.id}`}
                            className="mt-1 block text-base font-bold text-slate-900 hover:text-brand-700"
                          >
                            {quiz.title}
                          </Link>
                          <p className="mt-0.5 text-xs text-slate-500">
                            {[quiz.department, quiz.program, quiz.batch || quiz.category, quiz.academicYear, quiz.term, quiz.level ? `Level ${quiz.level}` : '']
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-400">Teacher: {quiz.teacherName || '—'}</p>
                        </div>
                        <Badge tone={statusMeta.tone}>
                          <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                          {statusMeta.label}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs sm:grid-cols-6">
                        <div>
                          <p className="font-mono font-bold text-slate-900">{quiz.totalMarks}</p>
                          <p className="text-[10px] text-slate-500">Max</p>
                        </div>
                        <div>
                          <p className="font-mono font-bold text-slate-900">{quiz.passMarks}</p>
                          <p className="text-[10px] text-slate-500">Pass</p>
                        </div>
                        <div>
                          <p className="font-mono font-bold text-slate-900">{quiz.durationMinutes}m</p>
                          <p className="text-[10px] text-slate-500">Time</p>
                        </div>
                        <div>
                          <p className="font-mono font-bold text-slate-900">{quiz.questionCount}</p>
                          <p className="text-[10px] text-slate-500">Qs</p>
                        </div>
                        <div>
                          <p className="font-mono font-bold text-slate-900">{quiz.registeredCount ?? 0}</p>
                          <p className="text-[10px] text-slate-500">Enrolled</p>
                        </div>
                        <div>
                          <p className="font-mono font-bold text-emerald-700">{quiz.completedAttemptCount}</p>
                          <p className="text-[10px] text-slate-500">Done</p>
                        </div>
                      </div>

                      {(quiz.opensAt || quiz.closesAt) && (
                        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          {quiz.opensAt ? <span>Opens: {formatQuizDateTime(quiz.opensAt)}</span> : null}
                          {quiz.closesAt ? <span>Closes: {formatQuizDateTime(quiz.closesAt)}</span> : null}
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-3">
                      <Link
                        to={`/teacher/quizzes/${quiz.id}`}
                        className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg brand-gradient px-3 text-xs font-semibold text-white shadow-[0_10px_20px_-12px_rgba(37,99,235,0.8)] transition hover:brightness-105"
                      >
                        <Eye className="h-3.5 w-3.5" /> Open
                      </Link>
                      <Link
                        to={`/teacher/quizzes/${quiz.id}?tab=results`}
                        className="focus-ring inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Users className="h-3.5 w-3.5" /> Results
                      </Link>
                      {quiz.status !== 'draft' ? (
                        <button
                          type="button"
                          onClick={() => copyLink(quiz)}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-100"
                          title="Copy student quiz URL"
                        >
                          <Link2 className="h-3.5 w-3.5" /> Copy Link
                        </button>
                      ) : null}
                      {quiz.rawStatus === 'draft' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => navigate(`/teacher/quizzes/${quiz.id}?tab=questions`)}
                            className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quiz.id}/publish` })}
                            className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Play className="h-3.5 w-3.5" /> Publish
                          </button>
                        </>
                      ) : null}
                      {quiz.rawStatus === 'published' ? (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quiz.id}/close` })}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                        >
                          <Square className="h-3 w-3" /> Close
                        </button>
                      ) : null}
                      {quiz.rawStatus === 'closed' && quiz.completedAttemptCount === 0 ? (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quiz.id}/reopen` })}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" /> Reopen
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quiz.id}/duplicate` })}
                        className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50"
                        title="Duplicate quiz"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      {quiz.rawStatus !== 'archived' ? (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quiz.id}/archive` })}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-2 text-xs text-slate-600 hover:bg-slate-50"
                          title="Archive quiz"
                        >
                          <Archive className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {quiz.attemptCount === 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Permanently delete "${quiz.title}"?`)) {
                              actionMutation.mutate({ method: 'delete', url: `/teacher/quizzes/${quiz.id}` });
                            }
                          }}
                          className="focus-ring inline-flex h-8 items-center gap-1 rounded-lg border border-rose-200 px-2 text-xs text-rose-600 hover:bg-rose-50"
                          title="Delete quiz"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {quiz.status !== 'draft' ? (
                        <a
                          href={quizStudentFullUrl(quiz)}
                          target="_blank"
                          rel="noreferrer"
                          className="focus-ring ml-auto inline-flex h-8 items-center gap-1 text-xs font-medium text-brand-700 hover:underline"
                        >
                          Portal <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <Pagination
            page={pagination.page}
            pages={pagination.pages}
            total={pagination.total}
            limit={limit}
            onPage={setPage}
            onLimit={(l) => {
              setLimit(l);
              setPage(1);
            }}
          />
        </CardBody>
      </Card>
    </div>
  );
}
