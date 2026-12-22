import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  Link2,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
  Users,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, errorMessage } from '../../lib/api';
import { QUIZ_STATUS_META, QUIZ_TYPE_LABELS, formatQuizDateTime, quizStudentFullUrl } from '../../lib/quiz';
import TeacherPageHeader from '../../components/teacher/TeacherPageHeader';
import QuizBuilder from '../../components/teacher/QuizBuilder';
import Alert from '../../components/ui/Alert';
import Badge from '../../components/ui/Badge';
import Button from '../../components/ui/Button';
import Card, { CardBody, CardHeader } from '../../components/ui/Card';
import ExportMenu from '../../components/ui/ExportMenu';
import FilterTabs from '../../components/ui/FilterTabs';
import Modal from '../../components/ui/Modal';
import SearchInput from '../../components/ui/SearchInput';
import StatCard from '../../components/ui/StatCard';
import { SkeletonRows } from '../../components/ui/Skeleton';

const VIOLATION_LABELS = {
  fullscreen_exit: 'Fullscreen Exited',
  tab_hidden: 'Tab Switched / Hidden',
  window_blur: 'Window Focus Lost',
  shortcut_blocked: 'Shortcut Blocked',
  context_menu: 'Right-Click Attempt',
  copy_paste: 'Copy / Paste Blocked',
  connection_lost: 'Connection Lost',
  connection_restored: 'Connection Restored',
  unlock_failed: 'Invalid Unlock Code',
  unlock_succeeded: 'Invigilator Unlocked',
  extra_time_added: 'Extra Time Granted',
};

export default function TeacherQuizDetail() {
  const { quizId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'overview';
  const setActiveTab = (t) => setSearchParams({ tab: t }, { replace: true });

  const [resultSearch, setResultSearch] = useState('');
  const [resultStatus, setResultStatus] = useState('all');
  const [resultSort, setResultSort] = useState('submittedAt');
  const [inspectAttemptId, setInspectAttemptId] = useState(null);
  const [extraTimeTarget, setExtraTimeTarget] = useState(null);
  const [extraMinutes, setExtraMinutes] = useState('10');
  const [extraReason, setExtraReason] = useState('');
  const [rebindTarget, setRebindTarget] = useState(null);
  const [rebindReason, setRebindReason] = useState('');
  const [newUnlockSecret, setNewUnlockSecret] = useState('');
  const [newAccessPin, setNewAccessPin] = useState('');

  const quizQuery = useQuery({
    queryKey: ['teacher', 'quiz', quizId],
    queryFn: async () => (await api.get(`/teacher/quizzes/${quizId}`)).data.quiz,
  });

  const quiz = quizQuery.data;
  const isLive = quiz?.status === 'live';

  const resultsQuery = useQuery({
    queryKey: ['teacher', 'quiz-results', quizId, { resultSearch, resultStatus, resultSort }],
    queryFn: async () =>
      (
        await api.get(`/teacher/quizzes/${quizId}/results`, {
          params: {
            search: resultSearch || undefined,
            status: resultStatus,
            sortBy: resultSort,
            sortDir: resultSort === 'name' || resultSort === 'studentNumber' ? 'asc' : 'desc',
          },
        })
      ).data,
    enabled: Boolean(quizId && (activeTab === 'results' || activeTab === 'overview')),
    refetchInterval: isLive && activeTab === 'results' ? 15000 : false,
  });

  const attemptsQuery = useQuery({
    queryKey: ['teacher', 'quiz-attempts', quizId],
    queryFn: async () => (await api.get(`/teacher/quizzes/${quizId}/attempts`)).data,
    enabled: Boolean(quizId && (activeTab === 'attempts' || activeTab === 'overview')),
    refetchInterval: isLive ? 10000 : false,
  });

  const securityQuery = useQuery({
    queryKey: ['teacher', 'quiz-security', quizId],
    queryFn: async () => (await api.get(`/teacher/quizzes/${quizId}/security-events`)).data,
    enabled: Boolean(quizId && activeTab === 'security'),
    refetchInterval: isLive && activeTab === 'security' ? 10000 : false,
  });

  const attemptDetailQuery = useQuery({
    queryKey: ['teacher', 'quiz-attempt-detail', quizId, inspectAttemptId],
    queryFn: async () => (await api.get(`/teacher/quizzes/${quizId}/attempts/${inspectAttemptId}`)).data.attempt,
    enabled: Boolean(inspectAttemptId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz', quizId] });
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-results', quizId] });
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-attempts', quizId] });
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quiz-security', quizId] });
    queryClient.invalidateQueries({ queryKey: ['teacher', 'quizzes'] });
  };

  const updateMutation = useMutation({
    mutationFn: async (payload) => (await api.patch(`/teacher/quizzes/${quizId}`, payload)).data.quiz,
    onSuccess: (updated) => {
      toast.success('Quiz updated.');
      queryClient.setQueryData(['teacher', 'quiz', quizId], updated);
      invalidateAll();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not update quiz.')),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ method = 'post', url, body }) => (await api[method](url, body)).data,
    onSuccess: (data) => {
      toast.success(data?.message || 'Done.');
      if (data?.deleted) {
        navigate('/teacher/quizzes');
        return;
      }
      invalidateAll();
    },
    onError: (err) => toast.error(errorMessage(err, 'Action failed.')),
  });

  const finalizeAllocationMutation = useMutation({
    mutationFn: async () => (await api.post(`/teacher/courses/${quiz.assignmentId}/quizzes/finalize-allocation`)).data,
    onSuccess: (data) => {
      toast.success(
        data?.sync?.reason === 'synced'
          ? `Allocation finalized & ${data.sync.synced} student mark(s) synced to course results.`
          : 'Quiz allocation finalized.',
      );
      invalidateAll();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not finalize quiz allocation.')),
  });

  const extraTimeMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/teacher/quizzes/${quizId}/attempts/${extraTimeTarget.id}/extra-time`, {
          minutes: Number(extraMinutes),
          reason: extraReason.trim(),
        })
      ).data,
    onSuccess: () => {
      toast.success(`Added ${extraMinutes} extra minute(s).`);
      setExtraTimeTarget(null);
      setExtraReason('');
      invalidateAll();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not add extra time.')),
  });

  const rebindMutation = useMutation({
    mutationFn: async () =>
      (
        await api.post(`/teacher/quizzes/${quizId}/attempts/${rebindTarget.id}/rebind-device`, {
          reason: rebindReason.trim(),
        })
      ).data,
    onSuccess: () => {
      toast.success('New browser authorized for this student attempt.');
      setRebindTarget(null);
      setRebindReason('');
      invalidateAll();
    },
    onError: (err) => toast.error(errorMessage(err, 'Could not authorize device switch.')),
  });

  const copyLink = async () => {
    const url = quizStudentFullUrl(quiz);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Student quiz link copied.');
    } catch {
      toast.info(url);
    }
  };

  if (quizQuery.isLoading) return <SkeletonRows rows={8} />;
  if (quizQuery.isError || !quiz) {
    return (
      <div className="space-y-6">
        <TeacherPageHeader backTo="/teacher/quizzes" eyebrow="Quizzes & Exams" title="Quiz Details" />
        <Alert tone="danger">{errorMessage(quizQuery.error, 'Quiz not found.')}</Alert>
      </div>
    );
  }

  const statusMeta = QUIZ_STATUS_META[quiz.status] || QUIZ_STATUS_META.draft;
  const monitor = attemptsQuery.data?.monitor || {};
  const resultStats = resultsQuery.data?.stats || {};
  const studentUrl = quizStudentFullUrl(quiz);

  const tabs = [
    { key: 'overview', label: 'Overview' },
    { key: 'questions', label: 'Questions', count: quiz.questionCount },
    { key: 'results', label: 'Student Results', count: quiz.completedAttemptCount },
    { key: 'attempts', label: 'Attempts & Live Monitor', count: quiz.attemptCount },
    { key: 'security', label: 'Security Events' },
    { key: 'settings', label: 'Settings' },
  ];

  return (
    <div className="space-y-6">
      <TeacherPageHeader
        backTo="/teacher/quizzes"
        eyebrow={`${quiz.courseCode} · ${quiz.courseTitle}`}
        title={quiz.title}
        subtitle={[quiz.department, quiz.program, quiz.batch || quiz.category, quiz.academicYear, quiz.term, quiz.level ? `Level ${quiz.level}` : '']
          .filter(Boolean)
          .join(' · ')}
        actions={
          <>
            <Badge tone={statusMeta.tone}>
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              {statusMeta.label}
            </Badge>
            {quiz.rawStatus === 'draft' ? (
              <Button onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/publish` })} loading={actionMutation.isPending}>
                <Play className="h-4 w-4" /> Publish / Schedule
              </Button>
            ) : null}
            {quiz.rawStatus === 'published' ? (
              <Button variant="secondary" onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/close` })}>
                <Square className="h-4 w-4" /> Close Quiz
              </Button>
            ) : null}
            {quiz.rawStatus === 'closed' && quiz.completedAttemptCount === 0 ? (
              <Button variant="secondary" onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/reopen` })}>
                <RotateCcw className="h-4 w-4" /> Reopen
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/duplicate` })}>
              <Copy className="h-4 w-4" /> Duplicate
            </Button>
          </>
        }
      />

      <FilterTabs tabs={tabs} value={activeTab} onChange={setActiveTab} />

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={Users} label="Eligible Students" value={quiz.registeredCount ?? 0} hint="Registered in offering" tone="indigo" />
            <StatCard icon={CheckCircle2} label="Completed" value={quiz.completedAttemptCount} hint={`${resultStats.completionRate ?? 0}% completion`} tone="emerald" />
            <StatCard icon={Activity} label="Average Mark" value={resultStats.averageMark ?? '—'} hint={`Out of ${quiz.totalMarks}`} tone="violet" />
            <StatCard icon={ShieldAlert} label="Fullscreen Alerts" value={monitor.withFullscreenViolations ?? 0} hint={`${monitor.withConnectionDrops ?? 0} repeated disconnects`} tone={monitor.withFullscreenViolations ? 'rose' : 'sky'} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Examination Link" subtitle="Share this unique desktop-only portal URL with enrolled students." />
              <CardBody className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                  <code className="min-w-0 flex-1 truncate text-xs text-slate-700">{studentUrl}</code>
                  <Button size="sm" variant="secondary" onClick={copyLink}>
                    <Link2 className="h-3.5 w-3.5" /> Copy
                  </Button>
                  <a
                    href={studentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50"
                  >
                    Open <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
                {quiz.rawStatus === 'draft' ? (
                  <Alert tone="warning">Students cannot access this link until the quiz is published.</Alert>
                ) : (
                <p className="text-xs text-slate-500">
                  Students open <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-brand-700">/quiz/{quiz.publicCode}</code> and sign in with their <strong>Student ID</strong> only
                  {quiz.hasAccessPin ? ' plus the quiz access PIN.' : '.'}
                </p>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader title="Course Mark Policy Sync" subtitle="Quizzes automatically feed into the course Quizzes component." />
              <CardBody className="space-y-3">
                {quiz.allocation ? (
                  <>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs">
                      <div>
                        <p className="font-mono text-base font-bold text-slate-900">{quiz.allocation.policyQuizMarks}</p>
                        <p className="text-slate-500">Policy</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-bold text-brand-700">{quiz.allocation.allocatedMarks}</p>
                        <p className="text-slate-500">Allocated</p>
                      </div>
                      <div>
                        <p className="font-mono text-base font-bold text-emerald-700">{quiz.allocation.remainingMarks}</p>
                        <p className="text-slate-500">Remaining</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!quiz.allocation.finalized ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          loading={finalizeAllocationMutation.isPending}
                          onClick={() => {
                            if (window.confirm('Confirm no more quiz marks will be allocated for this course?')) {
                              finalizeAllocationMutation.mutate();
                            }
                          }}
                        >
                          Finalize Quiz Allocation
                        </Button>
                      ) : (
                        <Badge tone="success">Allocation Finalized</Badge>
                      )}
                      {quiz.allocation.finalized && quiz.allocation.allClosed ? (
                        <Button
                          size="sm"
                          onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/sync-marks` })}
                        >
                          <RefreshCw className="h-3.5 w-3.5" /> Sync to Course Marks
                        </Button>
                      ) : null}
                    </div>
                    {quiz.allocation.syncedAt ? (
                      <p className="text-[11px] text-slate-500">Last synced: {formatQuizDateTime(quiz.allocation.syncedAt)}</p>
                    ) : null}
                  </>
                ) : null}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader title="Quiz Summary" />
            <CardBody className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
              <div><p className="text-xs text-slate-500">Max / Pass Marks</p><p className="font-mono font-semibold text-slate-900">{quiz.totalMarks} / {quiz.passMarks}</p></div>
              <div><p className="text-xs text-slate-500">Duration</p><p className="font-semibold text-slate-900">{quiz.durationMinutes} minutes</p></div>
              <div><p className="text-xs text-slate-500">Opens</p><p className="font-medium text-slate-800">{formatQuizDateTime(quiz.opensAt)}</p></div>
              <div><p className="text-xs text-slate-500">Closes</p><p className="font-medium text-slate-800">{formatQuizDateTime(quiz.closesAt)}</p></div>
              <div><p className="text-xs text-slate-500">Fullscreen Required</p><p className="font-semibold">{quiz.fullscreenRequired ? 'Yes' : 'No'}</p></div>
              <div><p className="text-xs text-slate-500">Unlock Secret</p><p className="font-semibold">{quiz.hasUnlockSecret ? 'Configured (Hashed)' : 'Not set'}</p></div>
              <div><p className="text-xs text-slate-500">Access PIN</p><p className="font-semibold">{quiz.hasAccessPin ? 'Enabled (Hashed)' : 'None'}</p></div>
              <div><p className="text-xs text-slate-500">Teacher</p><p className="font-semibold">{quiz.teacherName || '—'}</p></div>
            </CardBody>
          </Card>
        </div>
      )}

      {/* QUESTIONS TAB */}
      {activeTab === 'questions' && (
        <QuizBuilder
          key={`${quiz.id}-${quiz.updatedAt}`}
          initialValue={quiz}
          allocation={quiz.allocation}
          isEdit
          structureLocked={quiz.allocationLocked}
          originalMarks={quiz.totalMarks}
          onSave={(payload) => updateMutation.mutate(payload)}
          saving={updateMutation.isPending}
          saveLabel="Save Changes"
          onFinalizeAllocation={() => {
            if (window.confirm('Confirm no further quiz marks will be allocated for this course?')) {
              finalizeAllocationMutation.mutate();
            }
          }}
          finalizing={finalizeAllocationMutation.isPending}
        />
      )}

      {/* STUDENT RESULTS TAB */}
      {activeTab === 'results' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <StatCard icon={Users} label="Eligible" value={resultStats.eligible ?? 0} tone="indigo" />
            <StatCard icon={CheckCircle2} label="Passed" value={resultStats.passCount ?? 0} hint={`${resultStats.passRate ?? 0}% pass rate`} tone="emerald" />
            <StatCard icon={XCircle} label="Failed" value={resultStats.failCount ?? 0} hint={`${resultStats.failRate ?? 0}% fail rate`} tone="rose" />
            <StatCard icon={Activity} label="High / Low" value={resultStats.highestMark !== null ? `${resultStats.highestMark} / ${resultStats.lowestMark}` : '—'} hint={`Avg: ${resultStats.averageMark ?? '—'}`} tone="violet" />
            <StatCard icon={Clock} label="Missing" value={resultStats.missing ?? 0} hint={`${resultStats.inProgress ?? 0} in progress`} tone="amber" />
          </div>

          <Card>
            <CardHeader
              title="Student Results"
              subtitle="Click any submitted attempt to inspect answers and violation log."
              action={
                <ExportMenu
                  basePath={`/teacher/quizzes/${quizId}/results/export`}
                  filenamePrefix={`quiz-results-${quiz.courseCode || 'quiz'}`}
                />
              }
            />
            <CardBody className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <SearchInput value={resultSearch} onChange={setResultSearch} placeholder="Search name or student ID…" />
                <select
                  value={resultStatus}
                  onChange={(e) => setResultStatus(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="all">All statuses</option>
                  <option value="pass">PASS only</option>
                  <option value="fail">FAIL only</option>
                  <option value="in_progress">In Progress</option>
                  <option value="missing">Missing (Not Started)</option>
                </select>
                <select
                  value={resultSort}
                  onChange={(e) => setResultSort(e.target.value)}
                  className="focus-ring h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="submittedAt">Sort by Submission Time</option>
                  <option value="score">Sort by Score</option>
                  <option value="name">Sort by Name</option>
                  <option value="studentNumber">Sort by Student ID</option>
                </select>
              </div>

              {resultsQuery.isLoading ? (
                <SkeletonRows rows={5} />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <th className="py-3 pr-4">Student ID</th>
                        <th className="py-3 pr-4">Student Name</th>
                        <th className="py-3 pr-4 text-right">Score</th>
                        <th className="py-3 pr-4 text-right">Percentage</th>
                        <th className="py-3 pr-4 text-center">Status</th>
                        <th className="py-3 pr-4">Submitted</th>
                        <th className="py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(resultsQuery.data?.results || []).map((r) => (
                        <tr key={r.studentId} className="hover:bg-slate-50">
                          <td className="py-3 pr-4 font-mono text-xs font-semibold text-slate-700">{r.studentNumber}</td>
                          <td className="py-3 pr-4 font-medium text-slate-900">{r.studentName}</td>
                          <td className="py-3 pr-4 text-right font-mono">
                            {r.score !== null ? `${r.score} / ${r.maxMarks}` : '—'}
                          </td>
                          <td className="py-3 pr-4 text-right font-mono">
                            {r.percentage !== null ? `${r.percentage}%` : '—'}
                          </td>
                          <td className="py-3 pr-4 text-center">
                            <Badge
                              tone={
                                r.resultStatus === 'pass'
                                  ? 'success'
                                  : r.resultStatus === 'fail'
                                    ? 'danger'
                                    : r.resultStatus === 'in_progress'
                                      ? 'warning'
                                      : 'neutral'
                              }
                            >
                              {r.resultStatus.replace('_', ' ').toUpperCase()}
                            </Badge>
                          </td>
                          <td className="py-3 pr-4 text-xs text-slate-500">{formatQuizDateTime(r.submittedAt)}</td>
                          <td className="py-3 text-right">
                            {r.attemptId ? (
                              <Button size="sm" variant="secondary" onClick={() => setInspectAttemptId(r.attemptId)}>
                                <Eye className="h-3.5 w-3.5" /> Inspect
                              </Button>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      )}

      {/* ATTEMPTS & LIVE MONITOR TAB */}
      {activeTab === 'attempts' && (
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ['Eligible', monitor.eligible ?? 0],
              ['Logged In', monitor.loggedIn ?? 0],
              ['Started', monitor.started ?? 0],
              ['In Progress', monitor.inProgress ?? 0],
              ['Locked', monitor.locked ?? 0],
              ['Submitted', monitor.submitted ?? 0],
              ['Expired', monitor.expired ?? 0],
              ['Not Started', monitor.notStarted ?? 0],
              ['FS Violations', monitor.withFullscreenViolations ?? 0],
              ['Conn. Drops', monitor.withConnectionDrops ?? 0],
            ].map(([label, val]) => (
              <div key={label} className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{val}</p>
              </div>
            ))}
          </div>

          <Card>
            <CardHeader
              title="Live Attempts Monitor"
              subtitle={isLive ? 'Auto-refreshing every 10 seconds' : 'Historical attempt log'}
              action={
                <Button size="sm" variant="secondary" onClick={() => attemptsQuery.refetch()}>
                  <RefreshCw className="h-3.5 w-3.5" /> Refresh
                </Button>
              }
            />
            <CardBody className="overflow-x-auto">
              <table className="w-full min-w-[780px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-3">Student</th>
                    <th className="py-3 pr-3">Status</th>
                    <th className="py-3 pr-3">Progress</th>
                    <th className="py-3 pr-3">Flags</th>
                    <th className="py-3 pr-3">Last Activity</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(attemptsQuery.data?.attempts || []).map((a) => (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-3">
                        <p className="font-semibold text-slate-900">{a.studentName}</p>
                        <p className="font-mono text-xs text-slate-500">{a.studentNumber}</p>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge tone={a.status === 'submitted' ? 'success' : a.status === 'expired_submitted' ? 'warning' : a.status === 'locked' || a.fullscreenLocked ? 'danger' : 'brand'}>
                          {a.status === 'locked' ? 'LOCKED' : a.status.replace('_', ' ')}
                        </Badge>
                        {a.extraTimeMinutes > 0 ? <span className="ml-1 text-[11px] font-semibold text-brand-700">+{a.extraTimeMinutes}m</span> : null}
                      </td>
                      <td className="py-3 pr-3 font-mono text-xs text-slate-600">
                        {a.answeredCount} / {a.totalQuestions} answered
                      </td>
                      <td className="py-3 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {a.fullscreenLocked ? <Badge tone="danger">FS Locked</Badge> : null}
                          {a.fullscreenViolationCount > 0 ? <Badge tone="warning">FS×{a.fullscreenViolationCount}</Badge> : null}
                          {a.connectionDropCount > 0 ? (
                            <Badge tone="neutral">
                              <WifiOff className="h-3 w-3" /> ×{a.connectionDropCount}
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-xs text-slate-500">{formatQuizDateTime(a.lastActivityAt)}</td>
                      <td className="py-3 text-right space-x-1.5">
                        {['in_progress', 'locked'].includes(a.status) ? (
                          <>
                            <Button size="sm" variant="secondary" onClick={() => setExtraTimeTarget(a)}>
                              <Clock className="h-3.5 w-3.5" /> +Time
                            </Button>
                            {a.hasActiveDevice ? (
                              <Button size="sm" variant="secondary" onClick={() => setRebindTarget(a)} title="Authorize switching to a new browser">
                                <RefreshCw className="h-3.5 w-3.5" /> Rebind
                              </Button>
                            ) : null}
                          </>
                        ) : null}
                        <Button size="sm" variant="secondary" onClick={() => setInspectAttemptId(a.id)}>
                          <Eye className="h-3.5 w-3.5" /> View
                        </Button>
                      </td>
                    </tr>
                  ))}
                  {!attemptsQuery.data?.attempts?.length ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-xs text-slate-400">
                        No students have started this quiz yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </CardBody>
          </Card>
        </div>
      )}

      {/* SECURITY EVENTS TAB */}
      {activeTab === 'security' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard icon={ShieldAlert} label="Total Events" value={securityQuery.data?.summary?.totalEvents ?? 0} tone="indigo" />
            <StatCard icon={AlertTriangle} label="Fullscreen Exits" value={securityQuery.data?.summary?.fullscreenExits ?? 0} tone="rose" />
            <StatCard icon={Eye} label="Tab / Focus Losses" value={(securityQuery.data?.summary?.tabSwitches ?? 0) + (securityQuery.data?.summary?.windowBlurs ?? 0)} tone="amber" />
            <StatCard icon={KeyRound} label="Failed Unlocks" value={securityQuery.data?.summary?.unlockFailures ?? 0} tone="violet" />
          </div>

          <Card>
            <CardHeader title="Security & Proctoring Event Log" subtitle="Browser deterrence events recorded during active exam sessions." />
            <CardBody className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-3 pr-3">Timestamp (EAT)</th>
                    <th className="py-3 pr-3">Student</th>
                    <th className="py-3 pr-3">Event</th>
                    <th className="py-3">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(securityQuery.data?.events || []).map((ev, idx) => (
                    <tr key={`${ev.attemptId}-${idx}`}>
                      <td className="py-2.5 pr-3 font-mono text-xs text-slate-500">{formatQuizDateTime(ev.at)}</td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium text-slate-800">{ev.studentName}</span>
                        <span className="ml-2 font-mono text-xs text-slate-400">{ev.studentNumber}</span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge tone={['fullscreen_exit', 'unlock_failed'].includes(ev.type) ? 'danger' : ev.type === 'unlock_succeeded' ? 'success' : 'warning'}>
                          {VIOLATION_LABELS[ev.type] || ev.type}
                        </Badge>
                      </td>
                      <td className="py-2.5 text-xs text-slate-600">{ev.detail || '—'}</td>
                    </tr>
                  ))}
                  {!securityQuery.data?.events?.length ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-400">
                        No security events recorded.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </CardBody>
          </Card>
        </div>
      )}

      {/* SETTINGS TAB */}
      {activeTab === 'settings' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader title="Rotate Fullscreen Unlock Secret" subtitle="Stored securely as an Argon2 hash. Never exposed to students." />
            <CardBody className="space-y-3">
              <input
                type="password"
                value={newUnlockSecret}
                onChange={(e) => setNewUnlockSecret(e.target.value)}
                placeholder="New secret (min 4 characters)"
                className="focus-ring h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              />
              <Button
                disabled={newUnlockSecret.trim().length < 4}
                onClick={() => {
                  actionMutation.mutate({
                    url: `/teacher/quizzes/${quizId}/unlock`,
                    body: { secret: newUnlockSecret.trim() },
                  });
                  setNewUnlockSecret('');
                }}
              >
                <KeyRound className="h-4 w-4" /> Update Unlock Secret
              </Button>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Extra Quiz Access PIN" subtitle="Leave blank and update to disable the extra PIN requirement." />
            <CardBody className="space-y-3">
              <input
                type="password"
                value={newAccessPin}
                onChange={(e) => setNewAccessPin(e.target.value)}
                placeholder="Optional PIN (min 4 characters, or blank to clear)"
                className="focus-ring h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"
              />
              <Button
                variant="secondary"
                onClick={() => {
                  actionMutation.mutate({
                    url: `/teacher/quizzes/${quizId}/access-pin`,
                    body: { pin: newAccessPin.trim() },
                  });
                  setNewAccessPin('');
                }}
              >
                Save PIN Setting
              </Button>
            </CardBody>
          </Card>

          <Card className="lg:col-span-2 border-rose-200">
            <CardHeader title="Archive or Delete Quiz" subtitle="Quizzes with attempts are always archived to protect historical records." />
            <CardBody className="flex flex-wrap gap-3">
              {quiz.rawStatus !== 'archived' ? (
                <Button variant="secondary" onClick={() => actionMutation.mutate({ url: `/teacher/quizzes/${quizId}/archive` })}>
                  <Archive className="h-4 w-4" /> Archive Quiz
                </Button>
              ) : null}
              <Button
                variant="danger"
                onClick={() => {
                  if (window.confirm(quiz.attemptCount > 0 ? 'Archive this quiz? Historical student records will be kept.' : 'Permanently delete this quiz?')) {
                    actionMutation.mutate({ method: 'delete', url: `/teacher/quizzes/${quizId}` });
                  }
                }}
              >
                <Trash2 className="h-4 w-4" /> {quiz.attemptCount > 0 ? 'Archive (Has Attempts)' : 'Delete Permanently'}
              </Button>
            </CardBody>
          </Card>
        </div>
      )}

      {/* Inspect Individual Student Attempt Modal */}
      <Modal
        open={Boolean(inspectAttemptId)}
        onClose={() => setInspectAttemptId(null)}
        title={attemptDetailQuery.data ? `${attemptDetailQuery.data.studentName} (${attemptDetailQuery.data.studentNumber})` : 'Attempt Details'}
        subtitle={attemptDetailQuery.data ? `Status: ${attemptDetailQuery.data.status} · Score: ${attemptDetailQuery.data.earnedMarks ?? '—'} / ${attemptDetailQuery.data.maxMarks}` : ''}
        size="lg"
      >
        {attemptDetailQuery.isLoading ? (
          <SkeletonRows rows={4} />
        ) : attemptDetailQuery.data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-4">
              <div><p className="text-slate-500">Started</p><p className="font-semibold">{formatQuizDateTime(attemptDetailQuery.data.startedAt)}</p></div>
              <div><p className="text-slate-500">Submitted</p><p className="font-semibold">{formatQuizDateTime(attemptDetailQuery.data.submittedAt)}</p></div>
              <div><p className="text-slate-500">Percentage</p><p className="font-mono font-semibold">{attemptDetailQuery.data.percentage ?? '—'}%</p></div>
              <div><p className="text-slate-500">Violations</p><p className="font-mono font-semibold">{attemptDetailQuery.data.violations?.length || 0}</p></div>
            </div>

            <div className="space-y-2.5 max-h-[55vh] overflow-y-auto pr-1">
              {(attemptDetailQuery.data.questions || []).map((q) => (
                <div
                  key={q.id}
                  className={`rounded-xl border p-3 text-xs ${
                    q.status === 'correct'
                      ? 'border-emerald-200 bg-emerald-50/50'
                      : q.status === 'partial'
                        ? 'border-amber-200 bg-amber-50/50'
                        : 'border-rose-200 bg-rose-50/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                    <span>Q{q.index}. {q.text}</span>
                    <span className="shrink-0 font-mono">
                      {q.earnedMarks ?? '—'} / {q.marks} ({QUIZ_TYPE_LABELS[q.type]})
                    </span>
                  </div>
                  <p className="mt-1.5 text-slate-700"><strong>Student:</strong> {q.studentAnswer}</p>
                  <p className="mt-0.5 text-emerald-800"><strong>Correct:</strong> {q.correctAnswer}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Extra Time Modal */}
      <Modal
        open={Boolean(extraTimeTarget)}
        onClose={() => setExtraTimeTarget(null)}
        title="Grant Extra Examination Time"
        subtitle={extraTimeTarget ? `${extraTimeTarget.studentName} (${extraTimeTarget.studentNumber})` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setExtraTimeTarget(null)}>Cancel</Button>
            <Button
              loading={extraTimeMutation.isPending}
              disabled={!extraReason.trim() || extraReason.trim().length < 5 || Number(extraMinutes) < 1}
              onClick={() => extraTimeMutation.mutate()}
            >
              Grant Extra Time
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="info">This action is permanently recorded in the audit log and attempt history.</Alert>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Additional Minutes</label>
            <input
              type="number"
              min="1"
              max="240"
              value={extraMinutes}
              onChange={(e) => setExtraMinutes(e.target.value)}
              className="focus-ring h-10 w-full rounded-xl border border-slate-200 px-3 text-sm font-mono"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Reason (required for audit)</label>
            <textarea
              rows={3}
              value={extraReason}
              onChange={(e) => setExtraReason(e.target.value)}
              placeholder="e.g., Power outage in Lab B between 10:15 and 10:25 EAT"
              className="focus-ring w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
          </div>
        </div>
      </Modal>

      {/* Authorize Device Re-registration Modal */}
      <Modal
        open={Boolean(rebindTarget)}
        onClose={() => setRebindTarget(null)}
        title="Authorize Browser / Device Switch"
        subtitle={rebindTarget ? `${rebindTarget.studentName} (${rebindTarget.studentNumber})` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setRebindTarget(null)}>Cancel</Button>
            <Button
              loading={rebindMutation.isPending}
              disabled={!rebindReason.trim() || rebindReason.trim().length < 5}
              onClick={() => rebindMutation.mutate()}
            >
              Authorize Switch
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Alert tone="warning">
            This clears the student&apos;s previous browser binding so they can resume on another desktop/laptop. Saved answers, timer, and any active security lock are preserved.
          </Alert>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Reason (required for audit)</label>
            <textarea
              rows={3}
              value={rebindReason}
              onChange={(e) => setRebindReason(e.target.value)}
              placeholder="e.g., Lab PC #14 crashed; moved student to Lab PC #09"
              className="focus-ring w-full rounded-xl border border-slate-200 p-3 text-sm"
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
