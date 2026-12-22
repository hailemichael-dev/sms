export const QUIZ_TZ = 'Africa/Addis_Ababa';

export const QUIZ_TYPE_LABELS = {
  mcq_single: 'Multiple Choice',
  mcq_multiple: 'Multiple Choice (Legacy)',
  true_false: 'True / False',
  matching: 'Matching',
};

export const QUIZ_STATUS_META = {
  draft: { label: 'Draft', tone: 'neutral', dot: 'bg-slate-400' },
  scheduled: { label: 'Scheduled', tone: 'warning', dot: 'bg-amber-500' },
  live: { label: 'Live', tone: 'success', dot: 'bg-emerald-500' },
  completed: { label: 'Completed', tone: 'brand', dot: 'bg-brand-500' },
  archived: { label: 'Archived', tone: 'neutral', dot: 'bg-slate-400' },
};

export function formatQuizDateTime(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return (
    new Intl.DateTimeFormat('en-GB', {
      timeZone: QUIZ_TZ,
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date) + ' EAT'
  );
}

export function toLocalDateTimeInput(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: QUIZ_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hour = map.hour === '24' ? '00' : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

export function fromLocalDateTimeInput(value) {
  if (!value) return null;
  return new Date(`${value}:00+03:00`).toISOString();
}

export function makeLocalId(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function quizStudentFullUrl(quiz) {
  if (!quiz?.publicCode) return '';
  return `${window.location.origin}/quiz/${quiz.publicCode}`;
}

export function deterministicShuffle(items, seed = 42) {
  const copy = [...items];
  let s = seed;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  // Ensure Column B doesn't stay identically aligned when 2+ items exist
  if (copy.length >= 2 && copy.every((item, idx) => item === items[idx])) {
    const first = copy.shift();
    copy.push(first);
  }
  return copy;
}

export function questionTotalMarks(q) {
  if (q.type === 'matching' && Array.isArray(q.matchingPairs) && q.matchingPairs.length > 0) {
    const hasPairMarks = q.matchingPairs.some((p) => p.marks !== null && p.marks !== undefined && p.marks !== '');
    if (hasPairMarks) {
      return Math.round((q.matchingPairs.reduce((s, p) => s + (Number(p.marks) || 0), 0) + Number.EPSILON) * 100) / 100;
    }
  }
  return Number(q.marks) || 0;
}

export function emptyQuestion(type = 'mcq_single') {
  const id = makeLocalId('q');
  if (type === 'true_false') {
    return {
      id,
      type,
      text: '',
      marks: 1,
      explanation: '',
      partialCredit: true,
      options: [],
      correctOptionIds: [],
      correctBoolean: true,
      matchingPairs: [],
    };
  }
  if (type === 'matching') {
    return {
      id,
      type,
      text: '',
      marks: 4,
      explanation: '',
      partialCredit: true,
      options: [],
      correctOptionIds: [],
      correctBoolean: null,
      matchingPairs: [
        { id: makeLocalId('pair'), rightKey: makeLocalId('rk'), left: '', right: '', marks: 2 },
        { id: makeLocalId('pair'), rightKey: makeLocalId('rk'), left: '', right: '', marks: 2 },
      ],
    };
  }
  const optA = makeLocalId('opt');
  const optB = makeLocalId('opt');
  return {
    id,
    type: 'mcq_single',
    text: '',
    marks: 1,
    explanation: '',
    partialCredit: true,
    options: [
      { id: optA, text: '' },
      { id: optB, text: '' },
    ],
    correctOptionIds: [optA],
    correctBoolean: null,
    matchingPairs: [],
  };
}

export function validateQuizDraft(form, { allocation = null, isEdit = false, originalMarks = 0 } = {}) {
  if (!form.assignmentId && !isEdit) return 'Select a course offering.';
  if (!form.title?.trim() || form.title.trim().length < 2) return 'Enter a quiz title (at least 2 characters).';
  if (form.publicCode && !/^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$/.test(form.publicCode.trim())) {
    return 'Public quiz code can only use letters, numbers, hyphens, or underscores (2–60 characters).';
  }
  if (!Number(form.durationMinutes) || Number(form.durationMinutes) < 1) return 'Duration must be at least 1 minute.';
  if (form.opensAt && form.closesAt && new Date(form.opensAt) >= new Date(form.closesAt)) {
    return 'Closing date and time must be after opening date and time.';
  }

  const totalMarks = form.questions.reduce((s, q) => s + questionTotalMarks(q), 0);
  if (Number(form.passMarks) < 0) return 'Pass mark cannot be negative.';
  if (Number(form.passMarks) > totalMarks + 0.001) return `Pass mark (${form.passMarks}) cannot exceed maximum marks (${totalMarks}).`;

  for (let i = 0; i < form.questions.length; i += 1) {
    const q = form.questions[i];
    if (!q.text?.trim()) return `Question ${i + 1} is missing its text.`;
    if (q.type === 'mcq_multiple') {
      return `Question ${i + 1}: multiple-answer MCQs are not allowed. Use single-answer Multiple Choice.`;
    }
    if (q.type === 'matching') {
      if ((q.matchingPairs || []).length < 2) return `Question ${i + 1} needs at least 2 matching pairs.`;
      if ((q.matchingPairs || []).some((p) => !p.left?.trim() || !p.right?.trim())) {
        return `Question ${i + 1} has an incomplete matching pair.`;
      }
      if ((q.matchingPairs || []).some((p) => !Number(p.marks) || Number(p.marks) <= 0)) {
        return `Question ${i + 1}: every matching pair must have marks greater than zero.`;
      }
    } else {
      if (!Number(q.marks) || Number(q.marks) <= 0) return `Question ${i + 1} must have marks greater than zero.`;
    }
    if (q.type === 'mcq_single') {
      if ((q.options || []).length < 2) return `Question ${i + 1} needs at least 2 answer options.`;
      if ((q.options || []).some((o) => !o.text?.trim())) return `Question ${i + 1} has an empty answer option.`;
      if ((q.correctOptionIds || []).length !== 1) {
        return `Question ${i + 1} must have exactly one correct answer selected.`;
      }
    } else if (q.type === 'true_false') {
      if (typeof q.correctBoolean !== 'boolean') return `Question ${i + 1} must select True or False.`;
    }
  }

  if (allocation?.hasPolicy && totalMarks > 0) {
    const otherAllocated = isEdit ? Math.max(0, allocation.allocatedMarks - Number(originalMarks || 0)) : allocation.allocatedMarks;
    if (otherAllocated + totalMarks > allocation.policyQuizMarks + 0.001) {
      return `The quiz mark policy for this course is ${allocation.policyQuizMarks} marks. You have already allocated ${otherAllocated} marks. You cannot exceed the course policy.`;
    }
  }
  return null;
}
