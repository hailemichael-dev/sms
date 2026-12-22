import { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Eye,
  GripVertical,
  Lock,
  Plus,
  Save,
  Trash2,
  AlertTriangle,
  Shield,
  KeyRound,
} from 'lucide-react';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card, { CardBody, CardHeader } from '../ui/Card';
import Alert from '../ui/Alert';
import {
  QUIZ_TYPE_LABELS,
  emptyQuestion,
  fromLocalDateTimeInput,
  makeLocalId,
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
    title: initialValue?.title || '',
    description: initialValue?.description || '',
    instructions: initialValue?.instructions || '',
    passMarks: initialValue?.passMarks ?? 0,
    durationMinutes: initialValue?.durationMinutes ?? 30,
    opensAt: initialValue?.opensAt ? toLocalDateTimeInput(initialValue.opensAt) : '',
    closesAt: initialValue?.closesAt ? toLocalDateTimeInput(initialValue.closesAt) : '',
    randomizeQuestions: Boolean(initialValue?.randomizeQuestions),
    randomizeOptions: Boolean(initialValue?.randomizeOptions),
    showResultsImmediately: initialValue?.showResultsImmediately !== false,
    showCorrectAnswers: Boolean(initialValue?.showCorrectAnswers),
    fullscreenRequired: initialValue?.fullscreenRequired !== false,
    unlockSecret: '',
    accessPin: '',
    questions: (initialValue?.questions || []).map((q) => ({ ...q })),
  }));
  const [previewMode, setPreviewMode] = useState(false);
  const [dragIndex, setDragIndex] = useState(null);
  const [error, setError] = useState('');

  const totalMarks = useMemo(
    () => Math.round((form.questions.reduce((sum, q) => sum + (Number(q.marks) || 0), 0) + Number.EPSILON) * 100) / 100,
    [form.questions],
  );

  const policyQuizMarks = allocation?.policyQuizMarks ?? 0;
  const allocatedExcludingThis = isEdit
    ? Math.max(0, (allocation?.allocatedMarks ?? 0) - Number(originalMarks || 0))
    : (allocation?.allocatedMarks ?? 0);
  const remainingAfterThis = Math.max(0, Math.round(((policyQuizMarks - allocatedExcludingThis - totalMarks) + Number.EPSILON) * 100) / 100);
  const overPolicy = Boolean(allocation?.hasPolicy && allocatedExcludingThis + totalMarks > policyQuizMarks + 0.001);

  const setField = (key, value) => {
    setError('');
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const updateQuestion = (index, patch) => {
    setError('');
    setForm((prev) => ({
      ...prev,
      questions: prev.questions.map((q, i) => (i === index ? { ...q, ...patch } : q)),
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
    };
    if (!structureLocked) {
      finalPayload.questions = form.questions.map((q, idx) => ({ ...q, order: idx, marks: Number(q.marks) }));
    }
    if (form.unlockSecret.trim()) finalPayload.unlockSecret = form.unlockSecret.trim();
    if (form.accessPin.trim()) finalPayload.accessPin = form.accessPin.trim();
    onSave(finalPayload, payload.assignmentId);
  };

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
                <p className="text-xs text-rose-700 font-medium">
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
        <CardHeader title="Quiz Details & Schedule" subtitle="Configure the offering, timing, pass marks, and exam rules." />
        <CardBody className="grid gap-4 md:grid-cols-2">
          {!isEdit ? (
            <div className="md:col-span-2">
              <label className={labelClass}>Course Offering *</label>
              <select
                className={inputClass}
                value={form.assignmentId}
                onChange={(e) => {
                  setField('assignmentId', e.target.value);
                  onAssignmentChange?.(e.target.value);
                }}
                required
              >
                <option value="">Select a course offering…</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.courseCode} · {c.courseTitle} — {c.program} ({c.academicYear} · {c.term} · L{c.level}) [Remaining: {c.allocation?.remainingMarks ?? 0}/{c.allocation?.policyQuizMarks ?? 0}]
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="md:col-span-2">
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
              placeholder="Rules shown before the student clicks START QUIZ (e.g., desktop-only, no external materials, fullscreen required)."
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
        <CardHeader title="Security & Student Experience" subtitle="Attempts are permanently limited to 1 per student." icon={Shield} />
        <CardBody className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['randomizeQuestions', 'Randomize question order'],
              ['randomizeOptions', 'Randomize answer options'],
              ['showResultsImmediately', 'Show results after submit'],
              ['showCorrectAnswers', 'Allow correct answer review'],
              ['fullscreenRequired', 'Enforce fullscreen mode'],
            ].map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(form[key])}
                  onChange={(e) => setField(key, e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span>{label}</span>
              </label>
            ))}
            <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-100/70 px-3.5 py-2.5 text-sm text-slate-500">
              <Lock className="h-4 w-4" />
              <span>Max attempts: <strong>1</strong> (locked)</span>
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 pt-2">
            <div>
              <label className={labelClass}>
                <KeyRound className="mr-1 inline h-3.5 w-3.5" />
                Teacher Fullscreen Unlock Secret {initialValue?.hasUnlockSecret ? '(currently set — leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                className={inputClass}
                placeholder={initialValue?.hasUnlockSecret ? '•••••• (enter new secret to rotate)' : 'e.g., EXTQ (stored as Argon2 hash)'}
                value={form.unlockSecret}
                onChange={(e) => setField('unlockSecret', e.target.value)}
              />
              <p className="mt-1 text-[11px] text-slate-500">Required if a student exits fullscreen during the exam.</p>
            </div>
            <div>
              <label className={labelClass}>
                Optional Extra Access PIN {initialValue?.hasAccessPin ? '(currently set — leave blank to keep)' : ''}
              </label>
              <input
                type="password"
                className={inputClass}
                placeholder={initialValue?.hasAccessPin ? '•••••• (enter new PIN to change)' : 'Optional room PIN (stored as Argon2 hash)'}
                value={form.accessPin}
                onChange={(e) => setField('accessPin', e.target.value)}
              />
              <p className="mt-1 text-[11px] text-slate-500">Students must enter this PIN alongside Student ID & course code.</p>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Question Builder */}
      <Card>
        <CardHeader
          title={`Questions (${form.questions.length})`}
          subtitle={`Total marks: ${totalMarks} · Drag cards or use arrows to reorder`}
          action={
            <Button type="button" variant="secondary" size="sm" onClick={() => setPreviewMode((p) => !p)}>
              <Eye className="h-4 w-4" />
              {previewMode ? 'Edit Mode' : 'Preview'}
            </Button>
          }
        />
        <CardBody className="space-y-4">
          {!previewMode && !structureLocked ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('mcq_single')}>
                <Plus className="h-3.5 w-3.5" /> Multiple Choice (Single)
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('mcq_multiple')}>
                <Plus className="h-3.5 w-3.5" /> Multiple Choice (Multiple)
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('true_false')}>
                <Plus className="h-3.5 w-3.5" /> True / False
              </Button>
              <Button type="button" size="sm" variant="secondary" onClick={() => addQuestion('matching')}>
                <Plus className="h-3.5 w-3.5" /> Matching
              </Button>
            </div>
          ) : null}

          {!form.questions.length ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-8 text-center">
              <p className="text-sm font-semibold text-slate-700">No questions added yet</p>
              <p className="mt-1 text-xs text-slate-500">Use the buttons above to add Multiple Choice, True/False, or Matching questions.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {form.questions.map((q, idx) => (
                <div
                  key={q.id}
                  draggable={!previewMode && !structureLocked}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragIndex !== null && dragIndex !== idx) moveQuestion(dragIndex, idx);
                    setDragIndex(null);
                  }}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-200"
                >
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                    <div className="flex items-center gap-2">
                      {!previewMode && !structureLocked ? (
                        <GripVertical className="h-4 w-4 cursor-grab text-slate-400" />
                      ) : null}
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                        {idx + 1}
                      </span>
                      <Badge tone="neutral">{QUIZ_TYPE_LABELS[q.type] || q.type}</Badge>
                      <span className="font-mono text-xs font-semibold text-slate-600">{q.marks} mark{Number(q.marks) === 1 ? '' : 's'}</span>
                    </div>

                    {!previewMode && !structureLocked ? (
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

                  {previewMode || structureLocked ? (
                    <div className="space-y-2 text-sm text-slate-800">
                      <p className="font-medium whitespace-pre-wrap">{q.text}</p>
                      {(q.type === 'mcq_single' || q.type === 'mcq_multiple') && (
                        <ul className="space-y-1.5 pl-1">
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
                        <p className="text-xs font-semibold text-emerald-700">Correct answer: {q.correctBoolean ? 'True' : 'False'}</p>
                      )}
                      {q.type === 'matching' && (
                        <div className="grid gap-1.5 sm:grid-cols-2">
                          {(q.matchingPairs || []).map((p) => (
                            <div key={p.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                              <strong>{p.left}</strong> → {p.right}
                            </div>
                          ))}
                        </div>
                      )}
                      {q.explanation ? <p className="text-xs text-slate-500 italic">Explanation: {q.explanation}</p> : null}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid gap-3 md:grid-cols-[1fr_140px]">
                        <div>
                          <label className={labelClass}>Question Text *</label>
                          <textarea
                            rows={2}
                            className={textareaClass}
                            value={q.text}
                            onChange={(e) => updateQuestion(idx, { text: e.target.value })}
                            placeholder="Write the question clearly…"
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Marks *</label>
                          <input
                            type="number"
                            min="0.01"
                            max="1000"
                            step="0.01"
                            className={`${inputClass} font-mono`}
                            value={q.marks}
                            onChange={(e) => updateQuestion(idx, { marks: e.target.value })}
                          />
                        </div>
                      </div>

                      {/* Multiple Choice */}
                      {(q.type === 'mcq_single' || q.type === 'mcq_multiple') && (
                        <div className="space-y-2">
                          <label className={labelClass}>
                            Answer Options ({q.type === 'mcq_single' ? 'select one correct answer' : 'select all correct answers'})
                          </label>
                          {(q.options || []).map((opt, optIdx) => {
                            const checked = (q.correctOptionIds || []).includes(opt.id);
                            return (
                              <div key={opt.id} className="flex items-center gap-2">
                                <input
                                  type={q.type === 'mcq_single' ? 'radio' : 'checkbox'}
                                  name={`correct-${q.id}`}
                                  checked={checked}
                                  onChange={() => {
                                    if (q.type === 'mcq_single') {
                                      updateQuestion(idx, { correctOptionIds: [opt.id] });
                                    } else {
                                      const next = checked
                                        ? q.correctOptionIds.filter((id) => id !== opt.id)
                                        : [...q.correctOptionIds, opt.id];
                                      updateQuestion(idx, { correctOptionIds: next });
                                    }
                                  }}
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

                      {/* Matching */}
                      {q.type === 'matching' && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className={labelClass}>Matching Pairs (Column A ↔ Column B)</label>
                            <label className="flex items-center gap-1.5 text-xs text-slate-600">
                              <input
                                type="checkbox"
                                checked={q.partialCredit !== false}
                                onChange={(e) => updateQuestion(idx, { partialCredit: e.target.checked })}
                              />
                              Allow partial marks
                            </label>
                          </div>
                          {(q.matchingPairs || []).map((pair, pIdx) => (
                            <div key={pair.id} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                              <input
                                type="text"
                                className={inputClass}
                                placeholder={`Column A #${pIdx + 1} (e.g., HTML)`}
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
                                placeholder={`Column B #${pIdx + 1} (e.g., Structure)`}
                                value={pair.right}
                                onChange={(e) =>
                                  updateQuestion(idx, {
                                    matchingPairs: q.matchingPairs.map((p) => (p.id === pair.id ? { ...p, right: e.target.value } : p)),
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
                                  { id: makeLocalId('pair'), rightKey: makeLocalId('rk'), left: '', right: '' },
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
              ))}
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
