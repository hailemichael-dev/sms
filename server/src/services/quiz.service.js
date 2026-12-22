import crypto from 'node:crypto';
import mongoose from 'mongoose';
import argon2 from 'argon2';
import { Quiz, quizEffectiveStatus } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { CourseMarkPolicy } from '../models/CourseMarkPolicy.js';
import { CourseOffering, CourseRegistration } from '../models/Offering.js';
import { AppError } from '../utils/AppError.js';
import { ownFilter } from './registrar.helpers.js';
import {
  ASSIGNMENT_POPULATE,
  assignmentForTeacher,
  readAssignmentIdsForTeacher,
  activeEnrollments,
  studentName,
} from './teacherScope.service.js';
import { buildExport } from './export.service.js';
import { scoreAttempt, formatAnswerText, formatCorrectAnswerText } from './quizScoring.service.js';
import { syncCourseMarksForOffering } from './courseMarkSync.service.js';
import { audit } from './audit.service.js';
import { escapeRegex } from '../utils/text.js';

const ROUND2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;

function sanitizeSlug(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);
}

async function resolveUniquePublicCode(offering, requestedCode = null, excludeQuizId = null) {
  if (requestedCode) {
    const clean = sanitizeSlug(requestedCode);
    if (!clean || clean.length < 2) {
      throw new AppError(400, 'INVALID_QUIZ_CODE', 'Enter a valid quiz code (letters, numbers, hyphens, or underscores).');
    }
    const filter = { publicCode: clean };
    if (excludeQuizId) filter._id = { $ne: excludeQuizId };
    const exists = await Quiz.findOne(ownFilter(filter)).select('_id').lean();
    if (exists) {
      throw new AppError(409, 'QUIZ_CODE_EXISTS', `The public quiz code "${clean}" is already in use. Choose a unique slug such as ${clean}-Q2.`);
    }
    return clean;
  }

  const base = sanitizeSlug(offering?.course?.code || '') || `QUIZ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const firstTaken = await Quiz.findOne({ publicCode: base }).select('_id').lean();
  if (!firstTaken) return base;

  for (let i = 2; i <= 99; i += 1) {
    const candidate = `${base}-Q${i}`;
    const taken = await Quiz.findOne({ publicCode: candidate }).select('_id').lean();
    if (!taken) return candidate;
  }
  return `${base}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
}

// Per-offering mutex eliminates concurrent over-allocation on standalone MongoDB,
// while bumping `quizAllocationVersion` on CourseMarkPolicy prevents write-skew
// inside multi-document replica-set transactions.
const offeringLocks = new Map();
async function withOfferingMutex(offeringId, fn) {
  const key = String(offeringId);
  const prev = offeringLocks.get(key) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  offeringLocks.set(key, prev.then(() => gate));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (offeringLocks.get(key) === gate) {
      offeringLocks.delete(key);
    }
  }
}

let transactionsSupported = null;
async function withOptionalTransaction(fn) {
  if (transactionsSupported === false) return fn(null);
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    transactionsSupported = true;
    return result;
  } catch (err) {
    const msg = String(err?.message || '');
    if (
      err?.code === 20 ||
      msg.includes('Transaction numbers are only allowed') ||
      msg.includes('replica set') ||
      msg.includes('does not support retryable')
    ) {
      transactionsSupported = false;
      return fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

async function withAllocationGuard(offeringId, fn) {
  return withOfferingMutex(offeringId, () =>
    withOptionalTransaction(async (session) => {
      const opts = session ? { session } : {};
      // Serialize concurrent transactions targeting the same offering's policy document.
      await CourseMarkPolicy.updateOne(
        { offering: offeringId },
        { $inc: { quizAllocationVersion: 1 } },
        opts,
      );
      return fn(session);
    }),
  );
}

function makeId(prefix = 'q') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function normalizeAndValidateQuestions(rawQuestions = []) {
  if (!Array.isArray(rawQuestions)) {
    throw new AppError(400, 'INVALID_QUESTIONS', 'Questions must be an array.');
  }

  const seenQuestionIds = new Set();
  const normalized = rawQuestions.map((q, index) => {
    const qId = String(q.id || makeId('q')).trim();
    if (seenQuestionIds.has(qId)) {
      throw new AppError(400, 'DUPLICATE_QUESTION_ID', `Question ${index + 1} has a duplicate identifier.`);
    }
    seenQuestionIds.add(qId);

    const marks = ROUND2(Number(q.marks));
    const type = q.type;
    if (type === 'mcq_multiple') {
      throw new AppError(400, 'MCQ_SINGLE_ONLY', `Question ${index + 1}: multiple-answer MCQs are disabled. Use single-answer Multiple Choice.`);
    }
    if (type !== 'matching' && (!Number.isFinite(marks) || marks <= 0)) {
      throw new AppError(400, 'INVALID_MARKS', `Question ${index + 1} must have marks greater than zero.`);
    }

    const text = String(q.text || '').trim();
    if (!text) {
      throw new AppError(400, 'MISSING_QUESTION_TEXT', `Question ${index + 1} is missing its question text.`);
    }

    const base = {
      id: qId,
      order: index,
      type,
      text,
      marks,
      explanation: String(q.explanation || '').trim().slice(0, 2000),
      partialCredit: q.partialCredit !== false,
      options: [],
      correctOptionIds: [],
      correctBoolean: null,
      matchingPairs: [],
    };

    if (type === 'mcq_single') {
      const rawOptions = Array.isArray(q.options) ? q.options : [];
      if (rawOptions.length < 2) {
        throw new AppError(400, 'TOO_FEW_OPTIONS', `Question ${index + 1} must have at least two answer options.`);
      }
      const seenOptIds = new Set();
      const options = rawOptions.map((opt) => {
        const optId = String(opt.id || makeId('opt')).trim();
        const optText = String(opt.text || '').trim();
        if (!optText) {
          throw new AppError(400, 'EMPTY_OPTION', `Question ${index + 1} has an empty answer option.`);
        }
        if (seenOptIds.has(optId)) {
          throw new AppError(400, 'DUPLICATE_OPTION', `Question ${index + 1} has duplicate option identifiers.`);
        }
        seenOptIds.add(optId);
        return { id: optId, text: optText };
      });
      const correctIds = [...new Set((q.correctOptionIds || []).map(String))].filter((id) => seenOptIds.has(id));
      if (correctIds.length !== 1) {
        throw new AppError(400, 'INVALID_CORRECT_ANSWER', `Question ${index + 1} (single choice) must have exactly one correct answer.`);
      }
      base.options = options;
      base.correctOptionIds = correctIds;
    } else if (type === 'true_false') {
      if (typeof q.correctBoolean !== 'boolean') {
        throw new AppError(400, 'INVALID_CORRECT_ANSWER', `Question ${index + 1} (True/False) must specify True or False as the correct answer.`);
      }
      base.correctBoolean = q.correctBoolean;
    } else if (type === 'matching') {
      const rawPairs = Array.isArray(q.matchingPairs) ? q.matchingPairs : [];
      if (rawPairs.length < 2) {
        throw new AppError(400, 'TOO_FEW_PAIRS', `Question ${index + 1} (Matching) must have at least two valid pairs.`);
      }
      const seenPairIds = new Set();
      const seenRightKeys = new Set();
      const somePairMarks = rawPairs.some((p) => p.marks !== null && p.marks !== undefined && p.marks !== '');
      const pairs = rawPairs.map((pair) => {
        const pairId = String(pair.id || makeId('pair')).trim();
        let rightKey = String(pair.rightKey || makeId('rk')).trim();
        while (seenRightKeys.has(rightKey)) rightKey = makeId('rk');
        const left = String(pair.left || '').trim();
        const right = String(pair.right || '').trim();
        if (!left || !right) {
          throw new AppError(400, 'EMPTY_PAIR', `Question ${index + 1} has an incomplete matching pair.`);
        }
        if (seenPairIds.has(pairId)) {
          throw new AppError(400, 'DUPLICATE_PAIR', `Question ${index + 1} has duplicate pair identifiers.`);
        }
        let pairMarks = null;
        if (somePairMarks) {
          pairMarks = ROUND2(Number(pair.marks));
          if (!Number.isFinite(pairMarks) || pairMarks <= 0) {
            throw new AppError(400, 'INVALID_PAIR_MARKS', `Question ${index + 1}: every matching pair must have marks greater than zero.`);
          }
        }
        seenPairIds.add(pairId);
        seenRightKeys.add(rightKey);
        return { id: pairId, rightKey, left, right, marks: pairMarks };
      });
      if (somePairMarks) {
        base.marks = ROUND2(pairs.reduce((s, p) => s + Number(p.marks), 0));
      } else {
        if (!Number.isFinite(marks) || marks <= 0) {
          throw new AppError(400, 'INVALID_MARKS', `Question ${index + 1} must have marks greater than zero.`);
        }
        const even = ROUND2(marks / pairs.length);
        pairs.forEach((p, idx) => {
          p.marks = idx === pairs.length - 1 ? ROUND2(marks - even * (pairs.length - 1)) : even;
        });
        base.marks = marks;
      }
      base.matchingPairs = pairs;
    } else {
      throw new AppError(400, 'INVALID_QUESTION_TYPE', `Question ${index + 1} has an unsupported type.`);
    }

    return base;
  });

  const totalMarks = ROUND2(normalized.reduce((sum, q) => sum + q.marks, 0));
  return { questions: normalized, totalMarks };
}

export async function getQuizAllocation(offeringId, { excludeQuizId = null, session = null } = {}) {
  const policyQuery = CourseMarkPolicy.findOne({ offering: offeringId });
  if (session) policyQuery.session(session);
  const policy = await policyQuery.lean();

  const policyQuizMarks = ROUND2(Number(policy?.weights?.quizzes || 0));

  const match = {
    offering: offeringId,
    $or: [{ status: { $ne: 'archived' } }, { attemptCount: { $gt: 0 } }],
  };
  if (excludeQuizId) match._id = { $ne: excludeQuizId };

  const quizQuery = Quiz.find(ownFilter(match))
    .select('title totalMarks passMarks status opensAt closesAt attemptCount completedAttemptCount durationMinutes')
    .sort({ createdAt: 1 });
  if (session) quizQuery.session(session);
  const quizzes = await quizQuery.lean();

  const allocatedMarks = ROUND2(quizzes.reduce((sum, q) => sum + Number(q.totalMarks || 0), 0));
  const remainingMarks = ROUND2(Math.max(0, policyQuizMarks - allocatedMarks));
  const now = new Date();
  const allClosed =
    quizzes.length > 0 &&
    quizzes.every((q) => {
      const eff = quizEffectiveStatus(q, now);
      return eff === 'completed' || (eff === 'archived' && q.attemptCount > 0);
    });

  return {
    hasPolicy: Boolean(policy),
    policyQuizMarks,
    allocatedMarks,
    remainingMarks,
    finalized: Boolean(policy?.quizzesFinalized),
    finalizedAt: policy?.quizzesFinalizedAt || null,
    syncedAt: policy?.quizzesSyncedAt || null,
    allClosed,
    quizCount: quizzes.length,
    quizzes: quizzes.map((q) => ({
      id: String(q._id),
      title: q.title,
      totalMarks: q.totalMarks,
      status: quizEffectiveStatus(q, now),
      rawStatus: q.status,
      attemptCount: q.attemptCount || 0,
      completedAttemptCount: q.completedAttemptCount || 0,
    })),
  };
}

function assertAllocationFits(allocation, requestedMarks) {
  if (!allocation.hasPolicy) {
    throw new AppError(
      400,
      'MARK_POLICY_REQUIRED',
      'First set a course mark policy for this course before creating quizzes.',
    );
  }
  if (allocation.policyQuizMarks <= 0) {
    throw new AppError(
      400,
      'QUIZ_POLICY_ZERO',
      'The quiz mark policy for this course is 0 marks. Update the course mark policy before creating a quiz.',
    );
  }
  const projected = ROUND2(allocation.allocatedMarks + Number(requestedMarks || 0));
  if (projected > allocation.policyQuizMarks + 0.001) {
    throw new AppError(
      400,
      'QUIZ_POLICY_EXCEEDED',
      `The quiz mark policy for this course is ${allocation.policyQuizMarks} marks. You have already allocated ${allocation.allocatedMarks} marks. You cannot exceed the course policy.`,
      {
        policyQuizMarks: allocation.policyQuizMarks,
        allocatedMarks: allocation.allocatedMarks,
        remainingMarks: allocation.remainingMarks,
        requestedMarks: Number(requestedMarks || 0),
      },
    );
  }
}

export async function assertTeacherOwnsQuiz(teacherId, quizId, { write = false, includeSecrets = false } = {}) {
  let query = Quiz.findById(quizId);
  if (includeSecrets) query = query.select('+unlockSecretHash +accessPinHash');
  const quiz = await query.lean();
  if (!quiz) throw new AppError(404, 'QUIZ_NOT_FOUND', 'That quiz was not found.');
  const offering = await assignmentForTeacher(teacherId, quiz.offering, { write });
  return { quiz, offering };
}

const QUIZ_POPULATE = [
  {
    path: 'offering',
    populate: [
      ...ASSIGNMENT_POPULATE,
      { path: 'teacher', select: 'name email' },
    ],
  },
  { path: 'teacher', select: 'name email' },
];

export function quizDto(quiz, { includeQuestions = false, registeredCount = null, allocation = null } = {}) {
  const offering = quiz.offering && typeof quiz.offering === 'object' ? quiz.offering : null;
  const teacher = quiz.teacher && typeof quiz.teacher === 'object' ? quiz.teacher : offering?.teacher;
  const effectiveStatus = quizEffectiveStatus(quiz);

  const dto = {
    id: String(quiz._id),
    assignmentId: String(offering?._id ?? quiz.offering),
    courseId: String(offering?.course?._id ?? quiz.course),
    courseCode: offering?.course?.code || '',
    courseTitle: offering?.course?.title || '',
    departmentId: String(offering?.department?._id ?? quiz.department),
    department: offering?.department?.name || '',
    departmentCode: offering?.department?.code || '',
    programId: String(offering?.program?._id ?? quiz.program),
    programCode: offering?.program?.code || '',
    programName: offering?.program?.name || '',
    program: offering?.program ? [offering.program.code, offering.program.name].filter(Boolean).join(' · ') : '',
    academicYearId: String(offering?.academicYear?._id ?? quiz.academicYear),
    academicYear: offering?.academicYear?.label || '',
    term: quiz.term || offering?.term || '',
    level: quiz.level ?? offering?.level ?? null,
    batch: offering?.batch?.name || offering?.batch?.code || '',
    category: offering?.category || offering?.batch?.category || '',
    teacherId: teacher?._id ? String(teacher._id) : String(quiz.teacher || ''),
    teacherName: teacher?.name || teacher?.email || '',
    title: quiz.title,
    description: quiz.description || '',
    instructions: quiz.instructions || '',
    totalMarks: quiz.totalMarks,
    passMarks: quiz.passMarks,
    durationMinutes: quiz.durationMinutes,
    questionCount: Array.isArray(quiz.questions) ? quiz.questions.length : (quiz.questionCount ?? 0),
    opensAt: quiz.opensAt || null,
    closesAt: quiz.closesAt || null,
    status: effectiveStatus,
    rawStatus: quiz.status,
    publicCode: quiz.publicCode,
    studentUrl: `/quiz/${quiz.publicCode}`,
    randomizeQuestions: quiz.randomizeQuestions !== false,
    randomizeOptions: quiz.randomizeOptions !== false,
    showResultsImmediately: quiz.showResultsImmediately !== false,
    showCorrectAnswers: Boolean(quiz.showCorrectAnswers),
    fullscreenRequired: quiz.fullscreenRequired !== false,
    strictSecurity: quiz.strictSecurity !== false,
    hasUnlockSecret: Boolean(quiz.hasUnlockSecret),
    unlockSecretUpdatedAt: quiz.unlockSecretUpdatedAt || null,
    hasAccessPin: Boolean(quiz.hasAccessPin),
    maxAttempts: 1,
    allocationLocked: Boolean(quiz.allocationLocked) || (quiz.attemptCount || 0) > 0,
    attemptCount: quiz.attemptCount || 0,
    completedAttemptCount: quiz.completedAttemptCount || 0,
    registeredCount: registeredCount ?? null,
    publishedAt: quiz.publishedAt || null,
    closedAt: quiz.closedAt || null,
    archivedAt: quiz.archivedAt || null,
    createdAt: quiz.createdAt,
    updatedAt: quiz.updatedAt,
  };

  if (includeQuestions) {
    dto.questions = (quiz.questions || [])
      .slice()
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }
  if (allocation) dto.allocation = allocation;
  return dto;
}

export async function finalizeExpiredAttemptsForQuiz(quizId, { now = new Date() } = {}) {
  const expired = await QuizAttempt.find(
    ownFilter({
      quiz: quizId,
      status: { $in: ['in_progress', 'locked'] },
      expiresAt: { $lte: now },
    }),
  ).lean();

  if (!expired.length) return 0;

  let finalizedCount = 0;
  for (const attempt of expired) {
    const scored = scoreAttempt({
      questions: attempt.questionSnapshot || [],
      answers: attempt.answers || [],
      passMarks: attempt.passMarks,
      maxMarks: attempt.maxMarks,
    });
    const updated = await QuizAttempt.findOneAndUpdate(
      ownFilter({ _id: attempt._id, status: { $in: ['in_progress', 'locked'] } }),
      {
        $set: {
          status: 'expired_submitted',
          submittedAt: now,
          lastActivityAt: now,
          fullscreenLocked: false,
          activeDeviceBindingHash: null,
          deviceReleasedAt: now,
          earnedMarks: scored.earnedMarks,
          percentage: scored.percentage,
          passed: scored.passed,
          correctCount: scored.correctCount,
          partialCount: scored.partialCount,
          incorrectCount: scored.incorrectCount,
          unansweredCount: scored.unansweredCount,
          questionResults: scored.questionResults,
        },
      },
      { returnDocument: 'after' },
    ).lean();
    if (updated) {
      finalizedCount += 1;
      await Quiz.updateOne({ _id: quizId }, { $inc: { completedAttemptCount: 1 } });
    }
  }
  return finalizedCount;
}

export async function listQuizOptions(teacherId) {
  const offeringIds = await readAssignmentIdsForTeacher(teacherId, { includeCompleted: true });
  const offerings = await CourseOffering.find(ownFilter({ _id: { $in: offeringIds } }))
    .populate(ASSIGNMENT_POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  const [allocations, regCounts] = await Promise.all([
    Promise.all(offerings.map((o) => getQuizAllocation(o._id))),
    offerings.length
      ? CourseRegistration.aggregate([
          { $match: { offering: { $in: offerings.map((o) => o._id) }, status: 'registered' } },
          { $group: { _id: '$offering', count: { $sum: 1 } } },
        ])
      : [],
  ]);

  const regById = new Map(regCounts.map((r) => [String(r._id), r.count]));
  const academicYears = new Map();
  const programs = new Map();

  const courses = offerings.map((o, idx) => {
    if (o.academicYear?._id) academicYears.set(String(o.academicYear._id), { id: String(o.academicYear._id), label: o.academicYear.label });
    if (o.program?._id) programs.set(String(o.program._id), { id: String(o.program._id), code: o.program.code, name: o.program.name });
    return {
      id: String(o._id),
      courseCode: o.course?.code || '',
      courseTitle: o.course?.title || '',
      department: o.department?.name || '',
      programId: String(o.program?._id || ''),
      program: o.program ? [o.program.code, o.program.name].filter(Boolean).join(' · ') : '',
      academicYearId: String(o.academicYear?._id || ''),
      academicYear: o.academicYear?.label || '',
      term: o.term || '',
      level: o.level ?? null,
      batch: o.batch?.name || o.batch?.code || '',
      category: o.category || o.batch?.category || '',
      status: o.status,
      registeredCount: regById.get(String(o._id)) || 0,
      allocation: allocations[idx],
    };
  });

  return {
    courses,
    academicYears: [...academicYears.values()],
    programs: [...programs.values()],
  };
}

export async function listQuizzes(teacherId, query) {
  const offeringIds = await readAssignmentIdsForTeacher(teacherId, { includeCompleted: true });
  const baseMatch = { offering: { $in: offeringIds } };
  if (query.assignmentId) {
    baseMatch.offering = { $in: offeringIds.filter((id) => String(id) === String(query.assignmentId)) };
  }
  if (query.academicYear) baseMatch.academicYear = query.academicYear;
  if (query.program) baseMatch.program = query.program;
  if (query.search) {
    const rx = new RegExp(escapeRegex(String(query.search).trim()), 'i');
    baseMatch.title = rx;
  }

  const allRows = await Quiz.find(ownFilter(baseMatch))
    .populate(QUIZ_POPULATE)
    .sort({ createdAt: -1 })
    .lean();

  const now = new Date();
  const counts = {
    all: 0,
    draft: 0,
    scheduled: 0,
    live: 0,
    completed: 0,
    history: 0,
    archived: 0,
  };

  const withEffective = allRows.map((row) => {
    const eff = quizEffectiveStatus(row, now);
    if (eff !== 'archived') counts.all += 1;
    if (eff === 'draft') counts.draft += 1;
    if (eff === 'scheduled') counts.scheduled += 1;
    if (eff === 'live') counts.live += 1;
    if (eff === 'completed') {
      counts.completed += 1;
      counts.history += 1;
    }
    if (eff === 'archived') {
      counts.archived += 1;
      if ((row.attemptCount || 0) > 0) counts.history += 1;
    }
    return { row, eff };
  });

  const tab = query.tab || 'all';
  const filtered = withEffective.filter(({ row, eff }) => {
    if (tab === 'all') return eff !== 'archived';
    if (tab === 'draft') return eff === 'draft';
    if (tab === 'scheduled') return eff === 'scheduled';
    if (tab === 'live') return eff === 'live';
    if (tab === 'completed') return eff === 'completed';
    if (tab === 'history') return eff === 'completed' || (eff === 'archived' && (row.attemptCount || 0) > 0);
    if (tab === 'archived') return eff === 'archived';
    return true;
  });

  const total = filtered.length;
  const page = query.page || 1;
  const limit = query.limit || 20;
  const pageRows = filtered.slice((page - 1) * limit, page * limit);

  const pageOfferings = [...new Set(pageRows.map(({ row }) => String(row.offering?._id ?? row.offering)))];
  const regCounts = pageOfferings.length
    ? await CourseRegistration.aggregate([
        { $match: { offering: { $in: pageOfferings.map((id) => new mongoose.Types.ObjectId(id)) }, status: 'registered' } },
        { $group: { _id: '$offering', count: { $sum: 1 } } },
      ])
    : [];
  const regById = new Map(regCounts.map((r) => [String(r._id), r.count]));

  return {
    quizzes: pageRows.map(({ row }) =>
      quizDto(row, {
        registeredCount: regById.get(String(row.offering?._id ?? row.offering)) || 0,
      }),
    ),
    counts,
    stats: {
      total: counts.all,
      live: counts.live,
      scheduled: counts.scheduled,
      drafts: counts.draft,
      completed: counts.completed,
      archived: counts.archived,
      totalAttempts: allRows.reduce((s, r) => s + (r.completedAttemptCount || 0), 0),
    },
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createQuiz(teacherId, assignmentId, payload) {
  const offering = await assignmentForTeacher(teacherId, assignmentId, { write: true });
  const { questions, totalMarks } = normalizeAndValidateQuestions(payload.questions || []);

  if (payload.passMarks > totalMarks) {
    throw new AppError(400, 'INVALID_PASS_MARK', 'Pass marks cannot exceed the quiz maximum marks.');
  }
  if (payload.opensAt && payload.closesAt && new Date(payload.opensAt) >= new Date(payload.closesAt)) {
    throw new AppError(400, 'INVALID_WINDOW', 'The closing date and time must be after the opening date and time.');
  }

  let unlockSecretHash = null;
  if (payload.unlockSecret && String(payload.unlockSecret).trim()) {
    unlockSecretHash = await argon2.hash(String(payload.unlockSecret).trim());
  }
  let accessPinHash = null;
  if (payload.accessPin && String(payload.accessPin).trim()) {
    accessPinHash = await argon2.hash(String(payload.accessPin).trim());
  }

  const publicCode = await resolveUniquePublicCode(offering, payload.publicCode);

  const created = await withAllocationGuard(offering._id, async (session) => {
    const allocation = await getQuizAllocation(offering._id, { session });
    if (totalMarks > 0) {
      assertAllocationFits(allocation, totalMarks);
    } else if (!allocation.hasPolicy) {
      throw new AppError(400, 'MARK_POLICY_REQUIRED', 'First set a course mark policy for this course before creating quizzes.');
    }

    const doc = {
      offering: offering._id,
      course: offering.course?._id ?? offering.course,
      department: offering.department?._id ?? offering.department,
      program: offering.program?._id ?? offering.program,
      academicYear: offering.academicYear?._id ?? offering.academicYear,
      term: offering.term || '',
      level: offering.level ?? null,
      teacher: offering.teacher?._id ?? offering.teacher ?? teacherId,
      updatedBy: teacherId,
      title: payload.title,
      publicCode,
      description: payload.description || '',
      instructions: payload.instructions || '',
      questions,
      totalMarks,
      passMarks: ROUND2(payload.passMarks ?? 0),
      durationMinutes: Number(payload.durationMinutes || 30),
      opensAt: payload.opensAt || null,
      closesAt: payload.closesAt || null,
      status: 'draft',
      publicHash: crypto.randomBytes(16).toString('hex'),
      randomizeQuestions: payload.randomizeQuestions !== false,
      randomizeOptions: payload.randomizeOptions !== false,
      showResultsImmediately: payload.showResultsImmediately !== false,
      showCorrectAnswers: Boolean(payload.showCorrectAnswers),
      fullscreenRequired: payload.fullscreenRequired !== false,
      strictSecurity: payload.strictSecurity !== false,
      unlockSecretHash,
      hasUnlockSecret: Boolean(unlockSecretHash),
      unlockSecretUpdatedAt: unlockSecretHash ? new Date() : null,
      accessPinHash,
      hasAccessPin: Boolean(accessPinHash),
      maxAttempts: 1,
    };

    const [saved] = await Quiz.create([doc], session ? { session } : {});
    return saved;
  });

  const populated = await Quiz.findById(created._id).populate(QUIZ_POPULATE).lean();
  const allocation = await getQuizAllocation(offering._id);
  const registeredCount = await CourseRegistration.countDocuments({ offering: offering._id, status: 'registered' });
  return quizDto(populated, { includeQuestions: true, registeredCount, allocation });
}

export async function getQuizDetail(teacherId, quizId) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId);
  await finalizeExpiredAttemptsForQuiz(quiz._id);
  const [populated, registeredCount, allocation] = await Promise.all([
    Quiz.findById(quiz._id).populate(QUIZ_POPULATE).lean(),
    CourseRegistration.countDocuments({ offering: offering._id, status: 'registered' }),
    getQuizAllocation(offering._id),
  ]);
  return quizDto(populated, { includeQuestions: true, registeredCount, allocation });
}

export async function updateQuiz(teacherId, quizId, payload) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const hasAttempts = Boolean(quiz.allocationLocked) || (quiz.attemptCount || 0) > 0;

  if (quiz.status === 'archived') {
    throw new AppError(409, 'QUIZ_ARCHIVED', 'Archived quizzes cannot be edited.');
  }

  const set = { updatedBy: teacherId };
  let nextTotalMarks = quiz.totalMarks;

  if (payload.questions !== undefined) {
    if (hasAttempts) {
      throw new AppError(
        409,
        'QUIZ_STRUCTURE_LOCKED',
        'Students have already started this quiz. Its question structure and maximum marks are locked to preserve historical result integrity.',
      );
    }
    const validated = normalizeAndValidateQuestions(payload.questions);
    set.questions = validated.questions;
    set.totalMarks = validated.totalMarks;
    nextTotalMarks = validated.totalMarks;
  }

  const textFields = ['title', 'description', 'instructions', 'durationMinutes', 'randomizeQuestions', 'randomizeOptions', 'showResultsImmediately', 'showCorrectAnswers', 'fullscreenRequired', 'strictSecurity'];
  for (const field of textFields) {
    if (payload[field] !== undefined) set[field] = payload[field];
  }
  if (payload.publicCode !== undefined && String(payload.publicCode).toUpperCase() !== String(quiz.publicCode || '').toUpperCase()) {
    set.publicCode = await resolveUniquePublicCode(offering, payload.publicCode, quiz._id);
  }
  if (payload.opensAt !== undefined) set.opensAt = payload.opensAt || null;
  if (payload.closesAt !== undefined) set.closesAt = payload.closesAt || null;

  const finalOpens = set.opensAt !== undefined ? set.opensAt : quiz.opensAt;
  const finalCloses = set.closesAt !== undefined ? set.closesAt : quiz.closesAt;
  if (finalOpens && finalCloses && new Date(finalOpens) >= new Date(finalCloses)) {
    throw new AppError(400, 'INVALID_WINDOW', 'The closing date and time must be after the opening date and time.');
  }

  const nextPassMarks = payload.passMarks !== undefined ? ROUND2(payload.passMarks) : quiz.passMarks;
  if (nextPassMarks > nextTotalMarks) {
    throw new AppError(400, 'INVALID_PASS_MARK', 'Pass marks cannot exceed the quiz maximum marks.');
  }
  if (payload.passMarks !== undefined) set.passMarks = nextPassMarks;

  if (payload.unlockSecret !== undefined) {
    const trimmed = String(payload.unlockSecret || '').trim();
    if (trimmed) {
      set.unlockSecretHash = await argon2.hash(trimmed);
      set.hasUnlockSecret = true;
      set.unlockSecretUpdatedAt = new Date();
    } else {
      set.unlockSecretHash = null;
      set.hasUnlockSecret = false;
      set.unlockSecretUpdatedAt = null;
    }
  }

  if (payload.accessPin !== undefined) {
    const trimmed = String(payload.accessPin || '').trim();
    if (trimmed) {
      set.accessPinHash = await argon2.hash(trimmed);
      set.hasAccessPin = true;
    } else {
      set.accessPinHash = null;
      set.hasAccessPin = false;
    }
  }

  await withAllocationGuard(offering._id, async (session) => {
    if (payload.questions !== undefined && nextTotalMarks > 0) {
      const allocation = await getQuizAllocation(offering._id, { excludeQuizId: quiz._id, session });
      assertAllocationFits(allocation, nextTotalMarks);
    }
    const opts = { returnDocument: 'after', runValidators: true };
    if (session) opts.session = session;
    await Quiz.findByIdAndUpdate(quiz._id, { $set: set }, opts);
  });

  const [populated, registeredCount, allocation] = await Promise.all([
    Quiz.findById(quiz._id).populate(QUIZ_POPULATE).lean(),
    CourseRegistration.countDocuments({ offering: offering._id, status: 'registered' }),
    getQuizAllocation(offering._id),
  ]);
  return quizDto(populated, { includeQuestions: true, registeredCount, allocation });
}

export async function rotateQuizUnlockSecret(teacherId, quizId, secret) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const trimmed = String(secret || '').trim();
  if (trimmed.length < 4) {
    throw new AppError(400, 'SECRET_TOO_SHORT', 'The fullscreen unlock secret must be at least 4 characters.');
  }
  const hash = await argon2.hash(trimmed);
  await Quiz.updateOne(
    { _id: quiz._id },
    { $set: { unlockSecretHash: hash, hasUnlockSecret: true, unlockSecretUpdatedAt: new Date(), updatedBy: teacherId } },
  );
  return { hasUnlockSecret: true, unlockSecretUpdatedAt: new Date() };
}

export async function updateQuizAccessPin(teacherId, quizId, pin) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const trimmed = String(pin || '').trim();
  if (!trimmed) {
    await Quiz.updateOne({ _id: quiz._id }, { $set: { accessPinHash: null, hasAccessPin: false, updatedBy: teacherId } });
    return { hasAccessPin: false };
  }
  if (trimmed.length < 4) {
    throw new AppError(400, 'PIN_TOO_SHORT', 'The quiz access PIN must be at least 4 characters.');
  }
  const hash = await argon2.hash(trimmed);
  await Quiz.updateOne({ _id: quiz._id }, { $set: { accessPinHash: hash, hasAccessPin: true, updatedBy: teacherId } });
  return { hasAccessPin: true };
}

export async function publishQuiz(teacherId, quizId) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  if (quiz.status !== 'draft') {
    throw new AppError(409, 'QUIZ_STATE', 'Only a draft quiz can be published or scheduled.');
  }
  if (!quiz.questions?.length) {
    throw new AppError(400, 'NO_QUESTIONS', 'Add at least one valid question before publishing this quiz.');
  }
  const { totalMarks } = normalizeAndValidateQuestions(quiz.questions);
  if (quiz.passMarks > totalMarks) {
    throw new AppError(400, 'INVALID_PASS_MARK', 'Pass marks cannot exceed the quiz maximum marks.');
  }
  if (quiz.closesAt && new Date(quiz.closesAt) <= new Date()) {
    throw new AppError(400, 'INVALID_WINDOW', 'The closing time is already in the past. Update it before publishing.');
  }

  await withAllocationGuard(offering._id, async (session) => {
    const allocation = await getQuizAllocation(offering._id, { excludeQuizId: quiz._id, session });
    assertAllocationFits(allocation, totalMarks);
    const opts = { returnDocument: 'after' };
    if (session) opts.session = session;
    await Quiz.findByIdAndUpdate(
      quiz._id,
      { $set: { status: 'published', totalMarks, publishedAt: new Date(), updatedBy: teacherId } },
      opts,
    );
  });

  return getQuizDetail(teacherId, quizId);
}

export async function closeQuiz(teacherId, quizId) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  if (quiz.status !== 'published') {
    throw new AppError(409, 'QUIZ_STATE', 'Only a published/scheduled/live quiz can be closed.');
  }
  await finalizeExpiredAttemptsForQuiz(quiz._id);
  await Quiz.updateOne(
    { _id: quiz._id },
    { $set: { status: 'closed', closedAt: new Date(), updatedBy: teacherId } },
  );

  // If teacher has already finalized quiz allocation and all quizzes are now closed, sync automatically.
  const policy = await CourseMarkPolicy.findOne({ offering: offering._id }).lean();
  if (policy?.quizzesFinalized) {
    const alloc = await getQuizAllocation(offering._id);
    if (alloc.allClosed) {
      await syncQuizMarksToResults(offering._id, teacherId);
    }
  }
  return getQuizDetail(teacherId, quizId);
}

export async function archiveQuiz(teacherId, quizId) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  if (quiz.status === 'archived') {
    throw new AppError(409, 'QUIZ_STATE', 'This quiz is already archived.');
  }
  await finalizeExpiredAttemptsForQuiz(quiz._id);
  await Quiz.updateOne(
    { _id: quiz._id },
    { $set: { status: 'archived', archivedAt: new Date(), archivedBy: teacherId, updatedBy: teacherId } },
  );
  return getQuizDetail(teacherId, quizId);
}

export async function reopenQuiz(teacherId, quizId, { closesAt = null } = {}) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  if (quiz.status !== 'closed') {
    throw new AppError(409, 'QUIZ_STATE', 'Only a closed quiz can be reopened.');
  }
  const completedAttempts = await QuizAttempt.countDocuments(
    ownFilter({
      quiz: quiz._id,
      status: { $in: ['submitted', 'expired_submitted'] },
    }),
  );
  if (completedAttempts > 0) {
    throw new AppError(
      409,
      'QUIZ_HAS_COMPLETED_ATTEMPTS',
      'This quiz cannot be reopened because completed student attempts already exist.',
    );
  }
  const policy = await CourseMarkPolicy.findOne({ offering: quiz.offering }).lean();
  if (policy?.quizzesFinalized) {
    throw new AppError(
      409,
      'QUIZ_ALLOCATION_FINALIZED',
      'This quiz cannot be reopened because quiz mark allocation has already been finalized for this course.',
    );
  }
  if (closesAt && new Date(closesAt) <= new Date()) {
    throw new AppError(400, 'INVALID_WINDOW', 'The new closing time must be in the future.');
  }
  const nextClosesAt = closesAt ? new Date(closesAt) : quiz.closesAt && new Date(quiz.closesAt) > new Date() ? quiz.closesAt : null;
  await Quiz.updateOne(
    { _id: quiz._id },
    { $set: { status: 'published', closesAt: nextClosesAt, reopenedAt: new Date(), reopenedBy: teacherId, updatedBy: teacherId } },
  );
  return getQuizDetail(teacherId, quizId);
}

export async function deleteQuiz(teacherId, quizId) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const attemptCount = await QuizAttempt.countDocuments({ quiz: quiz._id });
  if (attemptCount > 0) {
    // Never destroy historical student records — archive instead.
    await Quiz.updateOne(
      { _id: quiz._id },
      { $set: { status: 'archived', archivedAt: new Date(), archivedBy: teacherId, updatedBy: teacherId } },
    );
    return { deleted: false, archived: true, message: 'This quiz has student attempts and was archived to preserve historical records.' };
  }
  await Quiz.deleteOne({ _id: quiz._id });
  return { deleted: true, archived: false, message: 'Quiz deleted permanently.' };
}

export async function duplicateQuiz(teacherId, quizId) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true, includeSecrets: true });
  const copiedQuestions = (quiz.questions || []).map((q, idx) => ({
    ...q,
    id: makeId('q'),
    order: idx,
    options: (q.options || []).map((o) => ({ ...o })),
    matchingPairs: (q.matchingPairs || []).map((p) => ({ ...p, id: makeId('pair'), rightKey: makeId('rk') })),
  }));

  const copyMarks = quiz.totalMarks;
  const copyCode = await resolveUniquePublicCode(offering, `${quiz.publicCode}-COPY`);
  const created = await withAllocationGuard(offering._id, async (session) => {
    const allocation = await getQuizAllocation(offering._id, { session });
    if (copyMarks > 0) {
      assertAllocationFits(allocation, copyMarks);
    }

    const [saved] = await Quiz.create(
      [
        {
          offering: offering._id,
          course: quiz.course,
          department: quiz.department,
          program: quiz.program,
          academicYear: quiz.academicYear,
          term: quiz.term,
          level: quiz.level,
          teacher: offering.teacher?._id ?? offering.teacher ?? teacherId,
          updatedBy: teacherId,
          title: `${quiz.title} (Copy)`.slice(0, 180),
          publicCode: copyCode,
          description: quiz.description,
          instructions: quiz.instructions,
          questions: copiedQuestions,
          totalMarks: copyMarks,
          passMarks: quiz.passMarks,
          durationMinutes: quiz.durationMinutes,
          opensAt: null,
          closesAt: null,
          status: 'draft',
          publicHash: crypto.randomBytes(16).toString('hex'),
          randomizeQuestions: quiz.randomizeQuestions,
          randomizeOptions: quiz.randomizeOptions,
          showResultsImmediately: quiz.showResultsImmediately,
          showCorrectAnswers: quiz.showCorrectAnswers,
          fullscreenRequired: quiz.fullscreenRequired,
          strictSecurity: quiz.strictSecurity !== false,
          unlockSecretHash: quiz.unlockSecretHash || null,
          hasUnlockSecret: Boolean(quiz.hasUnlockSecret),
          accessPinHash: quiz.accessPinHash || null,
          hasAccessPin: Boolean(quiz.hasAccessPin),
          duplicatedFrom: quiz._id,
        },
      ],
      session ? { session } : {},
    );
    return saved;
  });

  return getQuizDetail(teacherId, created._id);
}

export async function finalizeQuizAllocation(teacherId, assignmentId) {
  const offering = await assignmentForTeacher(teacherId, assignmentId, { write: true });
  const policy = await CourseMarkPolicy.findOne({ offering: offering._id });
  if (!policy) {
    throw new AppError(400, 'MARK_POLICY_REQUIRED', 'Set the course mark policy before finalizing quiz allocations.');
  }
  policy.quizzesFinalized = true;
  policy.quizzesFinalizedAt = new Date();
  policy.quizzesFinalizedBy = teacherId;
  await policy.save();

  const allocation = await getQuizAllocation(offering._id);
  let sync = null;
  if (allocation.allClosed) {
    sync = await syncQuizMarksToResults(offering._id, teacherId);
  }
  return { allocation: await getQuizAllocation(offering._id), sync };
}

export async function syncQuizMarksToResults(offeringId, actorId = null) {
  const result = await syncCourseMarksForOffering(offeringId, { actorId, write: true });
  return {
    synced: result.synced,
    skippedLocked: result.skippedLocked,
    reason: result.synced > 0 ? 'synced' : (result.componentMeta?.quizzes?.status === 'pending' ? 'quizzes_still_open' : 'unchanged'),
    componentMeta: result.componentMeta,
    syncedAt: result.syncedAt,
  };
}

export async function getQuizResults(teacherId, quizId, query = {}) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId);
  await finalizeExpiredAttemptsForQuiz(quiz._id);

  const [enrollments, attempts] = await Promise.all([
    activeEnrollments(offering._id),
    QuizAttempt.find({ quiz: quiz._id }).lean(),
  ]);

  const attemptByStudent = new Map(attempts.map((a) => [String(a.student), a]));
  const search = String(query.search || '').trim().toLowerCase();
  const statusFilter = query.status || 'all';
  const sortBy = query.sortBy || 'submittedAt';
  const sortDir = query.sortDir === 'asc' ? 1 : -1;

  const allRows = enrollments
    .filter((e) => e.student)
    .map((e) => {
      const s = e.student;
      const attempt = attemptByStudent.get(String(s._id));
      const completed = attempt && ['submitted', 'expired_submitted'].includes(attempt.status);
      return {
        studentId: String(s._id),
        studentNumber: s.studentId || '',
        studentName: studentName(s),
        attemptId: attempt ? String(attempt._id) : null,
        attemptStatus: attempt ? attempt.status : 'not_started',
        score: completed ? attempt.earnedMarks : null,
        maxMarks: quiz.totalMarks,
        percentage: completed ? attempt.percentage : null,
        passed: completed ? attempt.passed : null,
        resultStatus: !attempt
          ? 'missing'
          : attempt.status === 'locked'
            ? 'locked'
            : !completed
              ? 'in_progress'
              : attempt.passed
                ? 'pass'
                : 'fail',
        correctCount: completed ? attempt.correctCount : null,
        partialCount: completed ? attempt.partialCount : null,
        incorrectCount: completed ? attempt.incorrectCount : null,
        unansweredCount: completed ? attempt.unansweredCount : null,
        startedAt: attempt?.startedAt || null,
        submittedAt: attempt?.submittedAt || null,
        violationCount: attempt?.violations?.length || 0,
      };
    });

  const completedRows = allRows.filter((r) => r.resultStatus === 'pass' || r.resultStatus === 'fail');
  const passCount = completedRows.filter((r) => r.passed).length;
  const failCount = completedRows.filter((r) => !r.passed).length;
  const scores = completedRows.map((r) => Number(r.score || 0));

  const stats = {
    eligible: allRows.length,
    completed: completedRows.length,
    inProgress: allRows.filter((r) => r.resultStatus === 'in_progress').length,
    missing: allRows.filter((r) => r.resultStatus === 'missing').length,
    completionRate: allRows.length ? ROUND2((completedRows.length / allRows.length) * 100) : 0,
    averageMark: scores.length ? ROUND2(scores.reduce((s, v) => s + v, 0) / scores.length) : null,
    highestMark: scores.length ? ROUND2(Math.max(...scores)) : null,
    lowestMark: scores.length ? ROUND2(Math.min(...scores)) : null,
    passCount,
    failCount,
    passRate: completedRows.length ? ROUND2((passCount / completedRows.length) * 100) : 0,
    failRate: completedRows.length ? ROUND2((failCount / completedRows.length) * 100) : 0,
  };

  let filtered = allRows.filter((r) => {
    if (search && !`${r.studentName} ${r.studentNumber}`.toLowerCase().includes(search)) return false;
    if (statusFilter === 'pass') return r.resultStatus === 'pass';
    if (statusFilter === 'fail') return r.resultStatus === 'fail';
    if (statusFilter === 'missing') return r.resultStatus === 'missing';
    if (statusFilter === 'locked') return r.resultStatus === 'locked';
    if (statusFilter === 'in_progress') return r.resultStatus === 'in_progress' || r.resultStatus === 'locked';
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'score') {
      const av = a.score ?? -1;
      const bv = b.score ?? -1;
      return (av - bv) * sortDir || a.studentNumber.localeCompare(b.studentNumber);
    }
    if (sortBy === 'name') {
      return a.studentName.localeCompare(b.studentName) * sortDir;
    }
    if (sortBy === 'studentNumber') {
      return a.studentNumber.localeCompare(b.studentNumber) * sortDir;
    }
    const at = a.submittedAt ? new Date(a.submittedAt).getTime() : 0;
    const bt = b.submittedAt ? new Date(b.submittedAt).getTime() : 0;
    return (at - bt) * sortDir || a.studentNumber.localeCompare(b.studentNumber);
  });

  return {
    quiz: quizDto(await Quiz.findById(quiz._id).populate(QUIZ_POPULATE).lean()),
    stats,
    results: filtered,
  };
}

export async function getQuizAttemptsAndMonitor(teacherId, quizId) {
  const { quiz, offering } = await assertTeacherOwnsQuiz(teacherId, quizId);
  await finalizeExpiredAttemptsForQuiz(quiz._id);

  const [enrollments, attempts] = await Promise.all([
    activeEnrollments(offering._id),
    QuizAttempt.find({ quiz: quiz._id }).sort({ lastActivityAt: -1 }).lean(),
  ]);

  const loggedInSet = new Set((quiz.loggedInStudents || []).map((l) => String(l.student)));
  const attemptByStudent = new Map(attempts.map((a) => [String(a.student), a]));

  const monitor = {
    eligible: enrollments.length,
    loggedIn: loggedInSet.size,
    started: attempts.length,
    inProgress: attempts.filter((a) => a.status === 'in_progress').length,
    locked: attempts.filter((a) => a.status === 'locked' || a.fullscreenLocked).length,
    submitted: attempts.filter((a) => a.status === 'submitted').length,
    expired: attempts.filter((a) => a.status === 'expired_submitted').length,
    notStarted: Math.max(0, enrollments.length - attempts.length),
    withFullscreenViolations: attempts.filter((a) => (a.fullscreenViolationCount || 0) > 0).length,
    withConnectionDrops: attempts.filter((a) => (a.connectionDropCount || 0) >= 2).length,
  };

  const rows = attempts.map((a) => ({
    id: String(a._id),
    studentId: String(a.student),
    studentNumber: a.studentNumber,
    studentName: a.studentName,
    status: a.status,
    startedAt: a.startedAt,
    expiresAt: a.expiresAt,
    submittedAt: a.submittedAt,
    lastActivityAt: a.lastActivityAt,
    answeredCount: (a.answers || []).length,
    totalQuestions: (a.questionSnapshot || []).length,
    earnedMarks: a.earnedMarks,
    maxMarks: a.maxMarks,
    percentage: a.percentage,
    passed: a.passed,
    fullscreenLocked: Boolean(a.fullscreenLocked) || a.status === 'locked',
    lockReason: a.lockReason || a.fullscreenLockReason || '',
    lockCount: a.lockCount || 0,
    hasActiveDevice: Boolean(a.activeDeviceBoundAt && !a.deviceReleasedAt),
    activeDeviceBoundAt: a.activeDeviceBoundAt || null,
    activeDeviceLabel: a.activeDeviceLabel || '',
    fullscreenViolationCount: a.fullscreenViolationCount || 0,
    connectionDropCount: a.connectionDropCount || 0,
    violationCount: (a.violations || []).length,
    extraTimeMinutes: a.extraTimeMinutes || 0,
    deviceInfo: a.deviceInfo || null,
  }));

  const notStartedStudents = enrollments
    .filter((e) => e.student && !attemptByStudent.has(String(e.student._id)))
    .map((e) => ({
      studentId: String(e.student._id),
      studentNumber: e.student.studentId || '',
      studentName: studentName(e.student),
      loggedIn: loggedInSet.has(String(e.student._id)),
    }));

  return { monitor, attempts: rows, notStartedStudents };
}

export async function getQuizAttemptDetail(teacherId, quizId, attemptId) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId);
  await finalizeExpiredAttemptsForQuiz(quiz._id);
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quiz: quiz._id }).lean();
  if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'That student attempt was not found.');

  const snapById = new Map((attempt.questionSnapshot || []).map((q) => [String(q.id), q]));
  const answerById = new Map((attempt.answers || []).map((a) => [String(a.questionId), a]));
  const resultById = new Map((attempt.questionResults || []).map((r) => [String(r.questionId), r]));
  const order = (attempt.questionOrder || []).length ? attempt.questionOrder : (attempt.questionSnapshot || []).map((q) => q.id);

  const questions = order.map((qid, idx) => {
    const q = snapById.get(String(qid));
    const ans = answerById.get(String(qid));
    const res = resultById.get(String(qid));
    return {
      index: idx + 1,
      id: q.id,
      type: q.type,
      text: q.text,
      marks: q.marks,
      explanation: q.explanation || '',
      studentAnswer: formatAnswerText(q, ans),
      correctAnswer: formatCorrectAnswerText(q),
      status: res?.status || (ans ? 'recorded' : 'unanswered'),
      earnedMarks: res?.earnedMarks ?? null,
    };
  });

  return {
    attempt: {
      id: String(attempt._id),
      studentId: String(attempt.student),
      studentNumber: attempt.studentNumber,
      studentName: attempt.studentName,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      submittedAt: attempt.submittedAt,
      lastActivityAt: attempt.lastActivityAt,
      earnedMarks: attempt.earnedMarks,
      maxMarks: attempt.maxMarks,
      percentage: attempt.percentage,
      passed: attempt.passed,
      correctCount: attempt.correctCount,
      partialCount: attempt.partialCount,
      incorrectCount: attempt.incorrectCount,
      unansweredCount: attempt.unansweredCount,
      fullscreenLocked: Boolean(attempt.fullscreenLocked),
      fullscreenViolationCount: attempt.fullscreenViolationCount || 0,
      connectionDropCount: attempt.connectionDropCount || 0,
      extraTimeMinutes: attempt.extraTimeMinutes || 0,
      extraTimeAdjustments: attempt.extraTimeAdjustments || [],
      violations: attempt.violations || [],
      questions,
    },
  };
}

export async function addExtraTimeToAttempt(teacherId, quizId, attemptId, { minutes, reason }, req = null) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quiz: quiz._id });
  if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'That student attempt was not found.');
  if (!['in_progress', 'locked'].includes(attempt.status)) {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'Extra time can only be granted to an active attempt.');
  }

  const prevExpires = new Date(attempt.expiresAt);
  const baseTime = prevExpires > new Date() ? prevExpires : new Date();
  const nextExpires = new Date(baseTime.getTime() + Number(minutes) * 60_000);

  attempt.expiresAt = nextExpires;
  attempt.extraTimeMinutes = Number(attempt.extraTimeMinutes || 0) + Number(minutes);
  attempt.extraTimeAdjustments.push({
    minutes: Number(minutes),
    reason: String(reason).trim(),
    by: teacherId,
    previousExpiresAt: prevExpires,
    newExpiresAt: nextExpires,
    at: new Date(),
  });
  attempt.violations.push({
    type: 'extra_time_added',
    detail: `Teacher added ${minutes} extra minute(s): ${String(reason).trim()}`,
    at: new Date(),
    meta: { minutes: Number(minutes), by: String(teacherId) },
  });
  await attempt.save();

  audit({
    req,
    actorId: teacherId,
    action: 'teacher.quiz_extra_time_added',
    targetType: 'QuizAttempt',
    targetId: attempt._id,
    meta: { quizId: String(quiz._id), studentNumber: attempt.studentNumber, minutes, reason },
  });

  return {
    id: String(attempt._id),
    expiresAt: attempt.expiresAt,
    extraTimeMinutes: attempt.extraTimeMinutes,
  };
}

export async function authorizeDeviceRebind(teacherId, quizId, attemptId, { reason }, req = null) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId, { write: true });
  const attempt = await QuizAttempt.findOne({ _id: attemptId, quiz: quiz._id });
  if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'That student attempt was not found.');
  if (!['in_progress', 'locked'].includes(attempt.status)) {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'Device re-registration is only available for active or locked attempts.');
  }

  const prevBoundAt = attempt.activeDeviceBoundAt || null;
  const now = new Date();
  attempt.activeDeviceBindingHash = null;
  attempt.activeDeviceBoundAt = null;
  attempt.activeDeviceLabel = '';
  attempt.deviceRebindHistory.push({
    authorizedBy: teacherId,
    reason: String(reason).trim(),
    previousBoundAt: prevBoundAt,
    at: now,
  });
  attempt.violations.push({
    type: 'device_rebind_authorized',
    detail: `Teacher authorized device re-registration: ${String(reason).trim()}`,
    at: now,
    meta: { by: String(teacherId) },
  });
  await attempt.save();

  audit({
    req,
    actorId: teacherId,
    action: 'teacher.quiz_device_rebind_authorized',
    targetType: 'QuizAttempt',
    targetId: attempt._id,
    meta: { quizId: String(quiz._id), quizCode: quiz.publicCode, studentNumber: attempt.studentNumber, reason },
  });

  return { authorized: true, attemptId: String(attempt._id), at: now };
}

export async function getQuizSecurityEvents(teacherId, quizId) {
  const { quiz } = await assertTeacherOwnsQuiz(teacherId, quizId);
  const attempts = await QuizAttempt.find({ quiz: quiz._id })
    .select('student studentNumber studentName violations fullscreenViolationCount connectionDropCount fullscreenLocked')
    .lean();

  const events = [];
  for (const a of attempts) {
    for (const v of a.violations || []) {
      events.push({
        attemptId: String(a._id),
        studentId: String(a.student),
        studentNumber: a.studentNumber,
        studentName: a.studentName,
        type: v.type,
        detail: v.detail || '',
        at: v.at,
      });
    }
  }
  events.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());

  const summary = {
    totalEvents: events.length,
    fullscreenExits: events.filter((e) => e.type === 'fullscreen_exit').length,
    tabSwitches: events.filter((e) => e.type === 'tab_hidden').length,
    windowBlurs: events.filter((e) => e.type === 'window_blur').length,
    shortcutsBlocked: events.filter((e) => e.type === 'shortcut_blocked').length,
    unlockFailures: events.filter((e) => e.type === 'unlock_failed').length,
    unlockSuccesses: events.filter((e) => e.type === 'unlock_succeeded').length,
    connectionDrops: events.filter((e) => e.type === 'connection_lost').length,
  };

  return { summary, events };
}

export async function exportQuizResults(teacherId, quizId, format = 'xlsx') {
  const data = await getQuizResults(teacherId, quizId, {});
  const quiz = data.quiz;
  const columns = [
    { key: 'studentNumber', header: 'Student ID', width: 16 },
    { key: 'studentName', header: 'Student Name', width: 28 },
    { key: 'score', header: `Score (/${quiz.totalMarks})`, width: 14 },
    { key: 'percentage', header: 'Percentage %', width: 14 },
    { key: 'status', header: 'Status', width: 14 },
    { key: 'submittedAt', header: 'Submitted', width: 22 },
  ];
  const rows = data.results.map((r) => ({
    studentNumber: r.studentNumber,
    studentName: r.studentName,
    score: r.score ?? '—',
    percentage: r.percentage !== null ? `${r.percentage}%` : '—',
    status: r.resultStatus.toUpperCase(),
    submittedAt: r.submittedAt
      ? new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Africa/Addis_Ababa',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(r.submittedAt))
      : '—',
  }));
  return buildExport({
    format,
    filenamePrefix: `quiz-results-${quiz.courseCode || 'quiz'}-${quiz.title}`,
    title: `Quiz Results: ${quiz.title}`,
    subtitle: [quiz.courseCode, quiz.courseTitle, quiz.program, quiz.academicYear, quiz.term].filter(Boolean).join(' · '),
    summary: [
      { label: 'Eligible', value: data.stats.eligible },
      { label: 'Completed', value: data.stats.completed },
      { label: 'Average', value: data.stats.averageMark ?? '—' },
      { label: 'Pass rate', value: `${data.stats.passRate}%` },
    ],
    columns,
    rows,
  });
}
