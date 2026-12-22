import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  GripVertical,
  KeyRound,
  Lock,
  Plus,
  Save,
  Shield,
  ShieldAlert,
  Trash2,
  AlertTriangle,
  Globe,
} from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card, { CardBody, CardHeader } from '../ui/Card';
import Alert from '../ui/Alert';
import {
  QUIZ_TYPE_LABELS,
  deterministicShuffle,
  emptyQuestion,
  fromLocalDateTimeInput,
  makeLocalId,
  questionTotalMarks,
  toLocalDateTimeInput,
  validateQuizDraft,
} from '../../lib/quiz';

const inputClass =
  'focus-ring h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-500';
const textareaClass =
  'focus-ring w-full rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 disabled:bg-slate-50 disabled:text-slate-500';
const labelClass = 'mb-1 block text-xs font-semibold text-slate-600';

export default function QuizBuilder({
  initialValue,
  courses = [],
  allocation = null,
  isEdit = false,
  structureLocked = false,
  originalMarks = 0,
  onAssignmentChange,
  onSave,
  saving = false,
  saveLabel = 'Save quiz',
  onFinalizeAllocation,
  finalizing = false,
}) {
  const [form, setForm] = useState(() => ({
    assignmentId: initialValue?.assignmentId || '',
    publicCode: initialValue?.publicCode || '',
    title: initialValue?.title || '',
    description: initialValue?.description || '',
    instructions: initialValue?.instructions || '',
    passMarks: initialValue?.passMarks ?? 0,
    durationMinutes: initialValue?.durationMinutes ?? 30,
    opensAt: initialValue?.opensAt ? toLocalDateTimeInput(initialValue.opensAt) : '',
    closesAt: initialValue?.closesAt ? toLocalDateTimeInput(initialValue.closesAt) : '',
    randomizeQuestions: initialValue?.randomizeQuestions !== false,
    randomizeOptions: initialValue?.randomizeOptions !== false,
    showResultsImmediately: initialValue?.showResultsImmediately !== false,
    showCorrectAnswers: Boolean(initialValue?.showCorrectAnswers),
    fullscreenRequired: initialValue?.fullscreenRequired !== false,
    strictSecurity: initialValue?.strictSecurity !== false,
    unlockSecret: '',
    accessPin: '',
    questions: (initialValue?.questions || []).map((q) => ({ ...q })),
  }));
  // 'edit' | 'student_preview' | 'answer_key'
  const [viewMode, setViewMode] = useState('edit');
  const [dragIndex, setDragIndex] = useState(null);
  const [error, setError] = useState('');

  const totalMarks = useMemo(
    () =>
      Math.round(
        (form.questions.reduce((sum, q) => sum + questionTotalMarks(q), 0) + Number.EPSILON) * 100,
      ) / 100,
    [form.questions],
  );

  const selectedCourse = useMemo(
    () => courses.find((c) => c.id === form.assignmentId) || null,
    [courses, form.assignmentId],
  );

  const policyQuizMarks = allocation?.policyQuizMarks ?? 0;
  const allocatedExcludingThis = isEdit
    ? Math.max(0, (allocation?.allocatedMarks ?? 0) - Number(originalMarks || 0))
    : (allocation?.allocatedMarks ?? 0);
  const remainingAfterThis = Math.max(
    0,
    Math.round(((policyQuizMarks - allocatedExcludingThis - totalMarks) + Number.EPSILON) * 100) / 100,
  );
  const overPolicy = Boolean(allocation?.hasPolicy && allocatedExcludingThis + totalMarks > policyQuizMarks + 0.001);

  const setField = (key, value) => {
    setError('');
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateQuestion = (index, patch) => {
    setError('');
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => {
        if (i !== index) return q;
        const merged = { ...q, ...patch };
        if (merged.type === 'matching' && Array.isArray(merged.matchingPairs)) {
          merged.marks = questionTotalMarks(merged);
        }
        return merged;
      }),
    }));
  };

  const addQuestion = (type) => {
    setError('');
    setForm((prev) => ({ ...prev, questions: [...prev.questions, emptyQuestion(type)] }));
  };

  const removeQuestion = (index) => {
    setForm((prev) => ({ ...prev, questions: prev.questions.filter((_, i) => i !== index) }));
  };

  const duplicateQuestion = (index) => {
    const src = form.questions[index];
    const copy = {
      ...src,
      id: makeLocalId('q'),
      options: (src.options || []).map((o) => ({ ...o })),
      correctOptionIds: [...(src.correctOptionIds || [])],
      matchingPairs: (src.matchingPairs || []).map((p) => ({
        ...p,
        id: makeLocalId('pair'),
        rightKey: makeLocalId('rk'),
      })),
    };
    const next = [...form.questions];
    next.splice(index + 1, 0, copy);
    setForm((prev) => ({ ...prev, questions: next }));
  };

  const moveQuestion = (from, to) => {
    if (to < 0 || to >= form.questions.length || from === to) return;
    const next = [...form.questions];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setForm((prev) => ({ ...prev, questions: next }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const payload = {
      ...form,
      opensAt: form.opensAt ? fromLocalDateTimeInput(form.opensAt) : null,
      closesAt: form.closesAt ? fromLocalDateTimeInput(form.closesAt) : null,
      passMarks: Number(form.passMarks || 0),
      durationMinutes: Number(form.durationMinutes || 30),
    };
    const validationErr = validateQuizDraft(payload, { allocation, isEdit, originalMarks });
    if (validationErr) {
      setError(validationErr);
      return;
    }
    const finalPayload = {
      title: payload.title.trim(),
      description: payload.description.trim(),
      instructions: payload.instructions.trim(),
      passMarks: payload.passMarks,
      durationMinutes: payload.durationMinutes,
      opensAt: payload.opensAt,
      closesAt: payload.closesAt,
      randomizeQuestions: payload.randomizeQuestions,
      randomizeOptions: payload.randomizeOptions,
      showResultsImmediately: payload.showResultsImmediately,
      showCorrectAnswers: payload.showCorrectAnswers,
      fullscreenRequired: payload.fullscreenRequired,
      strictSecurity: payload.strictSecurity,
    };
    if (form.publicCode.trim()) {
      finalPayload.publicCode = form.publicCode.trim().toUpperCase();
    }
    if (!structureLocked) {
      finalPayload.questions = form.questions.map((q, idx) => ({
        ...q,
        order: idx,
        marks: questionTotalMarks(q),
        ...(q.type === 'matching'
          ? {
              matchingPairs: (q.matchingPairs || []).map((p) => ({
                id: p.id,
                rightKey: p.rightKey,
                left: p.left,
                right: p.right,
                marks: Number(p.marks),
              })),
            }
          : {}),
      }));
    }
    if (form.unlockSecret.trim()) finalPayload.unlockSecret = form.unlockSecret.trim();
    if (form.accessPin.trim()) finalPayload.accessPin = form.accessPin.trim();
    onSave(finalPayload, payload.assignmentId);
  };

  const effectiveSlugPreview = (form.publicCode || selectedCourse?.courseCode || 'CS-2001').toUpperCase();

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error ? (
        <Alert tone="danger" title="Please check the quiz">
          {error}
        </Alert>
      ) : null}

      {structureLocked ? (
        <Alert tone="warning" title="Structure & Marks Locked">
          Students have already started attempting this quiz. Question structure and maximum marks cannot be changed to preserve historical result integrity.
        </Alert>
      ) : null}

      {/* Course Mark Policy Allocation Bar */}
      {allocation ? (
        <Card className={overPolicy ? 'border-rose-300 bg-rose-50/40' : 'border-brand-200 bg-brand-50/30'}>
          <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-slate-800">Course Mark Policy — Quizzes Allocation</p>
                {allocation.finalized ? (
                  <Badge tone="success">Finalized</Badge>
                ) : (
                  <Badge tone="neutral">Open for allocation</Badge>
                )}
              </div>
              {!allocation.hasPolicy ? (
                <p className="text-xs font-medium text-rose-700">
                  No course mark policy is configured for this offering yet. Set the mark policy first before creating quizzes.
                </p>
              ) : (
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                  <span>Policy: <strong className="font-mono text-slate-900">{policyQuizMarks}</strong></span>
                  <span>Other quizzes: <strong className="font-mono text-slate-900">{allocatedExcludingThis}</strong></span>
                  <span>This quiz: <strong className="font-mono text-brand-700">{totalMarks}</strong></span>
                  <span>
                    Remaining:{' '}
                    <strong className={`font-mono ${overPolicy ? 'text-rose-700' : 'text-emerald-700'}`}>
                      {overPolicy ? `-${Math.round((allocatedExcludingThis + totalMarks - policyQuizMarks) * 100) / 100}` : remainingAfterThis}
                    </strong>
                  </span>
                </div>
              )}
              {allocation.hasPolicy && policyQuizMarks > 0 ? (
                <div className="mt-2 h-2 w-full max-w-md overflow-hidden rounded-full bg-slate-200">
                  <div
                    className={`h-full transition-all ${overPolicy ? 'bg-rose-500' : 'bg-brand-600'}`}
                    style={{ width: `${Math.min(100, ((allocatedExcludingThis + totalMarks) / policyQuizMarks) * 100)}%` }}
                  />
                </div>
              ) : null}
            </div>
            {onFinalizeAllocation && allocation.hasPolicy && !allocation.finalized ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={finalizing}
                onClick={onFinalizeAllocation}
              >
                <CheckCircle2 className="h-4 w-4" />
                Finalize quiz allocation
              </Button>
            ) : null}
          </CardBody>
        </Card>
      ) : null}

      {/* Core Settings */}
      <Card>
        <CardHeader title="Quiz Details, Public URL & Schedule" subtitle="Students access this quiz using a clean course code link — no hash or ID exposed." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          {!isEdit ? (
            <div className="md:col-span-2">
              <label className={labelClass}>Course Offering *</label>
              <select
                className={inputClass}
                value={form.assignmentId}
                onChange={(e) => {
                  const id = e.target.value;
                  const course = courses.find((c) => c.id === id);
                  setField('assignmentId', id);
                  if (course?.courseCode && !form.publicCode) {
                    setField('publicCode', course.courseCode.toUpperCase());
                  }
                  onAssignmentChange?.(id);
                }}
                required
              >
                <option value="">Select a course offering…</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.courseCode} · {c.courseTitle} — {c.program} ({[c.batch || c.category, c.academicYear, c.term, c.level ? `L${c.level}` : ''].filter(Boolean).join(' · ')}) [Students: {c.registeredCount ?? 0} · Remaining: {c.allocation?.remainingMarks ?? 0}/{c.allocation?.policyQuizMarks ?? 0}]
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div>
            <label className={labelClass}>Quiz Title *</label>
            <input
              type="text"
              className={inputClass}
              placeholder="e.g., Midterm Online Examination"
              value={form.title}
              onChange={(e) => setField('title', e.target.value)}
              required
            />
          </div>

          <div>
            <label className={labelClass}>
              <Globe className="mr-1 inline h-3.5 w-3.5 text-brand-600" />
              Public Quiz Code (Slug)
            </label>
            <input
              type="text"
              className={`${inputClass} font-mono uppercase`}
              placeholder="e.g., CS-2001 or CS-2001-Q2"
              value={form.publicCode}
              onChange={(e) => setField('publicCode', e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))}
            />
            <p className="mt-1 text-[11px] text-slate-500">
              Student URL: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-brand-700">/quiz/{effectiveSlugPreview}</code>
            </p>
          </div>

          <div className="md:col-span-2">
            <label className={labelClass}>Description</label>
            <textarea
              rows={2}
              className={textareaClass}
              placeholder="Short summary shown to students and faculty."
              value={form.description}
              onChange={(e) => setField('description', e.target.value)}
            />
          </div>

          <div className="md:col-span-2">
            <label className={labelClass}>Examination Instructions</label>
            <textarea
              rows={3}
              className={textareaClass}
              placeholder="Rules shown before the student clicks START QUIZ (desktop/laptop only, fullscreen required, strict security enabled)."
              value={form.instructions}
              onChange={(e) => setField('instructions', e.target.value)}
            />
          </div>

          <div>
            <label className={labelClass}>Duration (Minutes) *</label>
            <input
              type="number"
              min="1"
              max="480"
              className={inputClass}
              value={form.durationMinutes}
              onChange={(e) => setField('durationMinutes', e.target.value)}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Max Marks (Auto)</label>
              <input type="text" className={`${inputClass} font-mono font-semibold`} value={totalMarks} disabled readOnly />
            </div>
            <div>
              <label className={labelClass}>Pass Mark *</label>
              <input
                type="number"
                min="0"
                max={Math.max(0, totalMarks)}
                step="0.01"
                className={`${inputClass} font-mono`}
                value={form.passMarks}
                onChange={(e) => setField('passMarks', e.target.value)}
                required
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Opening Date & Time (Addis Ababa EAT)</label>
            <input
              type="datetime-local"
              className={inputClass}
              value={form.opensAt}
              onChange={(e) => setField('opensAt', e.target.value)}
            />
          </div>

          <div>
            <label className={labelClass}>Closing Date & Time (Addis Ababa EAT)</label>
            <input
              type="datetime-local"
              className={inputClass}
              value={form.closesAt}
              onChange={(e) => setField('closesAt', e.target.value)}
            />
          </div>
        </CardBody>
      </Card>

      {/* Security & Behaviour Settings */}
      <Card>
        <CardHeader title="Strict Exam Security & Experience" subtitle="Single attempt per student. Questions & options randomize independently per student." icon={Shield} />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['strictSecurity', 'Strict lock on violation'],
              ['fullscreenRequired', 'Enforce fullscreen mode'],
              ['randomizeQuestions', 'Randomize question order'],
              ['randomizeOptions', 'Randomize option order'],
              ['showResultsImmediately', 'Show results after submit'],
              ['showCorrectAnswers', 'Allow correct answer review'],
            ].map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-700 hover:bg-white">
                <input
                  type="checkbox"
                  checked={Boolean(form[key])}
                  onChange={(e) => setField(key, e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            <Lock className="h-3.5 w-3.5 text-slate-500" />
            <span>Max attempts: <strong>1</strong> (permanently enforced)</span>
            <span className="text-slate-300">·</span>
            <ShieldAlert className="h-3.5 w-3.5 text-indigo-500" />
            <span>One active browser binding per attempt (released on submit)</span>
          </div>

          <div className="grid gap-4 pt-2 md:grid-cols-2">
            <div>
              <label className={labelClass}>
                <KeyRound className="mr-1 inline h-3.5 w-3.5" />
                Teacher Unlock Secret {initialValue?.hasUnlockSecret ? '(configured — leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                className={inputClass}
                placeholder={initialValue?.hasUnlockSecret ? '•••••• (enter new secret to rotate)' : 'e.g., EXTQ (stored as Argon2 hash)'}
                value={form.unlockSecret}
                onChange={(e) => setField('unlockSecret', e.target.value)}
              />
              <p className="mt-1 text-[11px] text-slate-500">Required to unlock an exam after any fullscreen/focus violation.</p>
            </div>
            <div>
              <label className={labelClass}>
                Optional Extra Access PIN {initialValue?.hasAccessPin ? '(configured — leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                className={inputClass}
                placeholder={initialValue?.hasAccessPin ? '•••••• (enter new PIN to change)' : 'Optional room PIN (stored as Argon2 hash)'}
                value={form.accessPin}
                onChange={(e) => setField('accessPin', e.target.value)}
              />
              <p className="mt-1 text-[11px] text-slate-500">If enabled, students enter this PIN alongside their Student ID.</p>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Question Builder */}
      <Card>
        <CardHeader
          title={`Questions (${form.questions.length})`}
          subtitle={`Total marks: ${totalMarks} · Matching exercises count as ONE question`}
          action={
            <div className="flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              {[
                ['edit', 'Builder'],
                ['student_preview', 'Student Preview'],
                ['answer_key', 'Answer Key'],
              ].map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setViewMode(mode)}
                  className={`rounded-lg px-2.5 py-1.5 transition ${
                    viewMode === mode ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {mode === 'student_preview' ? <Eye className="mr-1 inline h-3 w-3" /> : null}
                  {label}
                </button>
              ))}
            </div>
          }
        />
        <CardBody className="space-y-4">
          {viewMode === 'edit' && !structureLocked ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('mcq_single')}>
                <Plus className="h-3.5 w-3.5" /> Multiple Choice (Single Answer)
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('true_false')}>
                <Plus className="h-3.5 w-3.5" /> True / False
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('matching')}>
                <Plus className="h-3.5 w-3.5" /> Matching (Column A & B)
              </Button>
            </div>
          ) : null}

          {!form.questions.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">No questions added yet</p>
              <p className="mt-1 text-xs text-slate-500">Add Single-Answer Multiple Choice, True/False, or Matching questions above.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {form.questions.map((q, idx) => {
                const qTotal = questionTotalMarks(q);
                const isEditing = viewMode === 'edit' && !structureLocked;
                const shuffledRight = q.type === 'matching'
                  ? deterministicShuffle((q.matchingPairs || []).map((p) => p.right), 17 + idx * 31)
                  : [];

                return (
                  <div
                    key={q.id}
                    draggable={isEditing}
                    onDragStart={() => setDragIndex(idx)}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragIndex !== null && dragIndex !== idx) moveQuestion(dragIndex, idx);
                      setDragIndex(null);
                    }}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-brand-200"
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-2">
                        {isEditing ? <GripVertical className="h-4 w-4 cursor-grab text-slate-400" /> : null}
                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                          {idx + 1}
                        </span>
                        <Badge tone="neutral">{QUIZ_TYPE_LABELS[q.type] || q.type}</Badge>
                        <span className="font-mono text-xs font-bold text-slate-700">
                          {qTotal} mark{qTotal === 1 ? '' : 's'}
                        </span>
                      </div>

                      {isEditing ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, idx - 1)}
                            disabled={idx === 0}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            title="Move up"
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveQuestion(idx, idx + 1)}
                            disabled={idx === form.questions.length - 1}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                            title="Move down"
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateQuestion(idx)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            title="Duplicate question"
                          >
                            <Copy className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeQuestion(idx)}
                            className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete question"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      ) : null}
                    </div>

                    {/* STUDENT PREVIEW MODE (shuffled Column B, no correct answers shown!) */}
                    {viewMode === 'student_preview' ? (
                      <div className="space-y-3 text-sm text-slate-800">
                        <p className="font-medium whitespace-pre-wrap">{q.text}</p>
                        {q.type === 'mcq_single' && (
                          <ul className="space-y-2">
                            {(q.options || []).map((opt) => (
                              <li key={opt.id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
                                <span className="h-4 w-4 rounded-full border-2 border-slate-300" />
                                {opt.text}
                              </li>
                            ))}
                          </ul>
                        )}
                        {q.type === 'true_false' && (
                          <div className="grid grid-cols-2 gap-3 text-xs font-semibold text-slate-600">
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">True</div>
                            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">False</div>
                          </div>
                        )}
                        {q.type === 'matching' && (
                          <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column A</p>
                              {(q.matchingPairs || []).map((p, pIdx) => (
                                <div key={p.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                                  <span><strong>{pIdx + 1}.</strong> {p.left}</span>
                                  <span className="font-mono text-[10px] text-slate-400">{p.marks || '—'} pts</span>
                                </div>
                              ))}
                            </div>
                            <div className="space-y-2">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Column B (Shuffled)</p>
                              {shuffledRight.map((txt, rIdx) => (
                                <div key={`${q.id}-r-${rIdx}`} className="rounded-xl border border-dashed border-brand-200 bg-brand-50/40 px-3 py-2 text-xs text-slate-700">
                                  {txt}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : viewMode === 'answer_key' || structureLocked ? (
                      /* TEACHER ANSWER KEY PREVIEW */
                      <div className="space-y-2.5 text-sm text-slate-800">
                        <p className="font-medium whitespace-pre-wrap">{q.text}</p>
                        {(q.type === 'mcq_single' || q.type === 'mcq_multiple') && (
                          <ul className="space-y-1.5">
                            {(q.options || []).map((opt) => {
                              const isCorrect = (q.correctOptionIds || []).includes(opt.id);
                              return (
                                <li
                                  key={opt.id}
                                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs ${
                                    isCorrect ? 'border-emerald-200 bg-emerald-50 font-semibold text-emerald-800' : 'border-slate-200 bg-slate-50 text-slate-600'
                                  }`}
                                >
                                  {isCorrect ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> : <span className="h-3.5 w-3.5" />}
                                  {opt.text}
                                </li>
                              );
                            })}
                          </ul>
                        )}
                        {q.type === 'true_false' && (
                          <p className="text-xs font-semibold text-emerald-700">Correct Answer: {q.correctBoolean ? 'True' : 'False'}</p>
                        )}
                        {q.type === 'matching' && (
                          <div className="grid gap-1.5 sm:grid-cols-2">
                            {(q.matchingPairs || []).map((p) => (
                              <div key={p.id} className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs text-emerald-900">
                                <span><strong>{p.left}</strong> → {p.right}</span>
                                <span className="font-mono text-[10px]">{p.marks ?? '—'} pts</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {q.explanation ? <p className="text-xs italic text-slate-500">Explanation: {q.explanation}</p> : null}
                      </div>
                    ) : (
                      /* EDIT MODE */
                      <div className="space-y-3">
                        <div className={`grid gap-3 ${q.type === 'matching' ? 'md:grid-cols-[1fr_140px]' : 'md:grid-cols-[1fr_140px]'}`}>
                          <div>
                            <label className={labelClass}>Question Text *</label>
                            <textarea
                              rows={2}
                              className={textareaClass}
                              value={q.text}
                              onChange={(e) => updateQuestion(idx, { text: e.target.value })}
                              placeholder={q.type === 'matching' ? 'e.g., Match each technology in Column A with its description in Column B.' : 'Write the question clearly…'}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>{q.type === 'matching' ? 'Total (Auto)' : 'Marks *'}</label>
                            <input
                              type="number"
                              min="0.01"
                              max="1000"
                              step="0.01"
                              disabled={q.type === 'matching'}
                              className={`${inputClass} font-mono font-semibold`}
                              value={q.type === 'matching' ? qTotal : q.marks}
                              onChange={(e) => updateQuestion(idx, { marks: e.target.value })}
                            />
                          </div>
                        </div>

                        {/* Single-answer MCQ */}
                        {q.type === 'mcq_single' && (
                          <div className="space-y-2">
                            <label className={labelClass}>Answer Options (select exactly one correct answer)</label>
                            {(q.options || []).map((opt, optIdx) => {
                              const checked = (q.correctOptionIds || []).includes(opt.id);
                              return (
                                <div key={opt.id} className="flex items-center gap-2">
                                  <input
                                    type="radio"
                                    name={`correct-${q.id}`}
                                    checked={checked}
                                    onChange={() => updateQuestion(idx, { correctOptionIds: [opt.id] })}
                                    className="h-4 w-4 text-emerald-600"
                                    title="Mark as correct answer"
                                  />
                                  <input
                                    type="text"
                                    className={inputClass}
                                    placeholder={`Option ${optIdx + 1}`}
                                    value={opt.text}
                                    onChange={(e) =>
                                      updateQuestion(idx, {
                                        options: q.options.map((o) => (o.id === opt.id ? { ...o, text: e.target.value } : o)),
                                      })
                                    }
                                  />
                                  <button
                                    type="button"
                                    disabled={q.options.length <= 2}
                                    onClick={() =>
                                      updateQuestion(idx, {
                                        options: q.options.filter((o) => o.id !== opt.id),
                                        correctOptionIds: q.correctOptionIds.filter((id) => id !== opt.id),
                                      })
                                    }
                                    className="rounded-lg p-2 text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              );
                            })}
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                updateQuestion(idx, {
                                  options: [...q.options, { id: makeLocalId('opt'), text: '' }],
                                })
                              }
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Option
                            </Button>
                          </div>
                        )}

                        {/* True / False */}
                        {q.type === 'true_false' && (
                          <div className="flex gap-3">
                            {[true, false].map((val) => (
                              <label
                                key={String(val)}
                                className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-semibold transition ${
                                  q.correctBoolean === val
                                    ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                                    : 'border-slate-200 bg-slate-50 text-slate-600'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`tf-${q.id}`}
                                  checked={q.correctBoolean === val}
                                  onChange={() => updateQuestion(idx, { correctBoolean: val })}
                                  className="h-4 w-4 text-emerald-600"
                                />
                                {val ? 'True' : 'False'}
                              </label>
                            ))}
                          </div>
                        )}

                        {/* Matching with per-pair marks */}
                        {q.type === 'matching' && (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className={labelClass}>Matching Pairs (Column A ↔ Column B · marks per pair)</label>
                              <label className="flex items-center gap-1.5 text-xs text-slate-600">
                                <input
                                  type="checkbox"
                                  checked={q.partialCredit !== false}
                                  onChange={(e) => updateQuestion(idx, { partialCredit: e.target.checked })}
                                />
                                Partial marks per correct pair
                              </label>
                            </div>
                            <div className="grid grid-cols-[1fr_1fr_92px_auto] gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              <span>Column A</span>
                              <span>Column B (Correct Match)</span>
                              <span className="text-right">Marks</span>
                              <span />
                            </div>
                            {(q.matchingPairs || []).map((pair, pIdx) => (
                              <div key={pair.id} className="grid grid-cols-[1fr_1fr_92px_auto] items-center gap-2">
                                <input
                                  type="text"
                                  className={inputClass}
                                  placeholder={`Item ${pIdx + 1} (e.g., HTML)`}
                                  value={pair.left}
                                  onChange={(e) =>
                                    updateQuestion(idx, {
                                      matchingPairs: q.matchingPairs.map((p) => (p.id === pair.id ? { ...p, left: e.target.value } : p)),
                                    })
                                  }
                                />
                                <input
                                  type="text"
                                  className={inputClass}
                                  placeholder={`Match ${pIdx + 1} (e.g., Structure)`}
                                  value={pair.right}
                                  onChange={(e) =>
                                    updateQuestion(idx, {
                                      matchingPairs: q.matchingPairs.map((p) => (p.id === pair.id ? { ...p, right: e.target.value } : p)),
                                    })
                                  }
                                />
                                <input
                                  type="number"
                                  min="0.01"
                                  max="1000"
                                  step="0.01"
                                  className={`${inputClass} text-right font-mono`}
                                  value={pair.marks ?? ''}
                                  placeholder="2"
                                  onChange={(e) =>
                                    updateQuestion(idx, {
                                      matchingPairs: q.matchingPairs.map((p) =>
                                        p.id === pair.id ? { ...p, marks: e.target.value === '' ? '' : Number(e.target.value) } : p,
                                      ),
                                    })
                                  }
                                />
                                <button
                                  type="button"
                                  disabled={q.matchingPairs.length <= 2}
                                  onClick={() =>
                                    updateQuestion(idx, {
                                      matchingPairs: q.matchingPairs.filter((p) => p.id !== pair.id),
                                    })
                                  }
                                  className="rounded-lg p-2 text-rose-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </div>
                            ))}
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() =>
                                updateQuestion(idx, {
                                  matchingPairs: [
                                    ...q.matchingPairs,
                                    { id: makeLocalId('pair'), rightKey: makeLocalId('rk'), left: '', right: '', marks: 2 },
                                  ],
                                })
                              }
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Pair
                            </Button>
                          </div>
                        )}

                        <div>
                          <label className={labelClass}>Explanation (optional — shown during post-exam review if enabled)</label>
                          <input
                            type="text"
                            className={inputClass}
                            placeholder="Why is this the correct answer?"
                            value={q.explanation || ''}
                            onChange={(e) => updateQuestion(idx, { explanation: e.target.value })}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Summary & Save Bar */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <span className="text-slate-600">
                Questions: <strong className="font-mono text-slate-900">{form.questions.length}</strong>
              </span>
              <span className="text-slate-600">
                Total Marks: <strong className={`font-mono ${overPolicy ? 'text-rose-600' : 'text-brand-700'}`}>{totalMarks}</strong>
              </span>
              <span className="text-slate-600">
                Pass Mark: <strong className="font-mono text-slate-900">{form.passMarks || 0}</strong>
              </span>
              {overPolicy ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                  <AlertTriangle className="h-4 w-4" /> Exceeds course policy
                </span>
              ) : null}
            </div>
            <Button type="submit" loading={saving} disabled={overPolicy}>
              <Save className="h-4 w-4" />
              {saveLabel}
            </Button>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
