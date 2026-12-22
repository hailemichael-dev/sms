import crypto from 'node:crypto';
import argon2 from 'argon2';
import mongoose from 'mongoose';
import { Quiz, quizEffectiveStatus, isQuizOpenForStart } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { CourseMarkPolicy } from '../models/CourseMarkPolicy.js';
import { CourseRegistration } from '../models/Offering.js';
import { Student } from '../models/Student.js';
import { AppError } from '../utils/AppError.js';
import { ownFilter } from './registrar.helpers.js';
import { ASSIGNMENT_POPULATE, studentName } from './teacherScope.service.js';
import { scoreAttempt, sanitizeQuestionForStudent, formatAnswerText, formatCorrectAnswerText } from './quizScoring.service.js';
import { signQuizVerifyToken, signQuizAttemptToken } from './quizToken.service.js';
import { generateStudentQuizResultPdf } from './quizPdf.service.js';
import { notifyUser } from './notification.service.js';
import { syncCourseMarksForOffering } from './courseMarkSync.service.js';

// Cryptographically secure Fisher-Yates shuffle
function cryptoShuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function hashDeviceToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function generateDeviceToken() {
  return crypto.randomBytes(32).toString('base64url');
}

function safeEqualHash(leftHex, rightHex) {
  if (!leftHex || !rightHex) return false;
  const a = Buffer.from(String(leftHex), 'utf8');
  const b = Buffer.from(String(rightHex), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function deviceCookieName(attemptId) {
  return `qdb_${String(attemptId)}`;
}

const LOCKING_VIOLATIONS = new Set([
  'fullscreen_exit',
  'tab_hidden',
  'window_blur',
  'page_hide',
  'escape_pressed',
  'f11_pressed',
  'navigated_away',
  'shortcut_blocked',
]);

const VIOLATION_HUMAN_LABELS = {
  fullscreen_exit: 'Fullscreen exited',
  tab_hidden: 'Tab switched / hidden',
  window_blur: 'Browser window lost focus',
  page_hide: 'Page hidden / minimized / closed',
  escape_pressed: 'Escape key pressed',
  f11_pressed: 'F11 fullscreen toggle pressed',
  navigated_away: 'Attempted to navigate away',
  shortcut_blocked: 'Restricted shortcut pressed',
};

const PUBLIC_POPULATE = {
  path: 'offering',
  populate: [...ASSIGNMENT_POPULATE, { path: 'teacher', select: 'name email' }],
};

async function loadPublicQuizByCode(quizCode, { includeSecrets = false } = {}) {
  const clean = String(quizCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{1,59}$/.test(clean)) {
    throw new AppError(404, 'QUIZ_NOT_FOUND', 'That examination code is not valid.');
  }
  let query = Quiz.findOne({ publicCode: clean }).populate(PUBLIC_POPULATE);
  if (includeSecrets) query = query.select('+unlockSecretHash +accessPinHash');
  const quiz = await query.lean();
  if (!quiz || quiz.status === 'draft') {
    throw new AppError(404, 'QUIZ_NOT_FOUND', 'That examination is not available.');
  }
  return quiz;
}

function publicQuizMeta(quiz) {
  const offering = quiz.offering && typeof quiz.offering === 'object' ? quiz.offering : null;
  const eff = quizEffectiveStatus(quiz);
  return {
    publicCode: quiz.publicCode,
    title: quiz.title,
    description: quiz.description || '',
    instructions: quiz.instructions || '',
    courseCode: offering?.course?.code || '',
    courseTitle: offering?.course?.title || '',
    department: offering?.department?.name || '',
    program: offering?.program ? [offering.program.code, offering.program.name].filter(Boolean).join(' · ') : '',
    academicYear: offering?.academicYear?.label || '',
    term: quiz.term || offering?.term || '',
    level: quiz.level ?? offering?.level ?? null,
    batch: offering?.batch?.name || offering?.batch?.code || '',
    category: offering?.category || offering?.batch?.category || '',
    teacherName: offering?.teacher?.name || offering?.teacher?.email || 'Instructor',
    totalMarks: quiz.totalMarks,
    passMarks: quiz.passMarks,
    durationMinutes: quiz.durationMinutes,
    questionCount: Array.isArray(quiz.questions) ? quiz.questions.length : 0,
    opensAt: quiz.opensAt || null,
    closesAt: quiz.closesAt || null,
    status: eff,
    isOpen: isQuizOpenForStart(quiz),
    fullscreenRequired: quiz.fullscreenRequired !== false,
    strictSecurity: quiz.strictSecurity !== false,
    hasUnlockSecret: Boolean(quiz.hasUnlockSecret),
    requiresAccessPin: Boolean(quiz.hasAccessPin),
    showResultsImmediately: quiz.showResultsImmediately !== false,
    showCorrectAnswers: Boolean(quiz.showCorrectAnswers),
  };
}

export async function getPublicQuizMeta(quizCode) {
  const quiz = await loadPublicQuizByCode(quizCode);
  return { quiz: publicQuizMeta(quiz), serverTime: new Date() };
}

export async function finalizeAttemptIfExpired(attemptDocOrLean, now = new Date()) {
  if (!attemptDocOrLean || !['in_progress', 'locked'].includes(attemptDocOrLean.status)) return attemptDocOrLean;
  if (new Date(attemptDocOrLean.expiresAt) > now) return attemptDocOrLean;

  const scored = scoreAttempt({
    questions: attemptDocOrLean.questionSnapshot || [],
    answers: attemptDocOrLean.answers || [],
    passMarks: attemptDocOrLean.passMarks,
    maxMarks: attemptDocOrLean.maxMarks,
  });

  const updated = await QuizAttempt.findOneAndUpdate(
    ownFilter({ _id: attemptDocOrLean._id, status: { $in: ['in_progress', 'locked'] } }),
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
    await Quiz.updateOne({ _id: updated.quiz }, { $inc: { completedAttemptCount: 1 } });
    return updated;
  }
  return QuizAttempt.findById(attemptDocOrLean._id).lean();
}

function buildStudentResultPayload(quiz, attempt) {
  const showResults = quiz.showResultsImmediately !== false;
  const showAnswers = showResults && Boolean(quiz.showCorrectAnswers);

  const payload = {
    attemptId: String(attempt._id),
    status: attempt.status,
    submittedAt: attempt.submittedAt,
    studentName: attempt.studentName,
    studentNumber: attempt.studentNumber,
    maxMarks: attempt.maxMarks,
    passMarks: attempt.passMarks,
    showResultsImmediately: showResults,
    showCorrectAnswers: showAnswers,
  };

  if (showResults) {
    payload.earnedMarks = attempt.earnedMarks;
    payload.percentage = attempt.percentage;
    payload.passed = attempt.passed;
    payload.correctCount = attempt.correctCount;
    payload.partialCount = attempt.partialCount;
    payload.incorrectCount = attempt.incorrectCount;
    payload.unansweredCount = attempt.unansweredCount;
  }

  if (showAnswers) {
    const snapById = new Map((attempt.questionSnapshot || []).map((q) => [String(q.id), q]));
    const ansById = new Map((attempt.answers || []).map((a) => [String(a.questionId), a]));
    const resById = new Map((attempt.questionResults || []).map((r) => [String(r.questionId), r]));
    const order = (attempt.questionOrder || []).length ? attempt.questionOrder : (attempt.questionSnapshot || []).map((q) => q.id);

    payload.review = order
      .map((qid, idx) => {
        const q = snapById.get(String(qid));
        if (!q) return null;
        const ans = ansById.get(String(qid));
        const res = resById.get(String(qid));
        return {
          index: idx + 1,
          questionId: q.id,
          type: q.type,
          text: q.text,
          marks: q.marks,
          earnedMarks: res?.earnedMarks ?? 0,
          status: res?.status || 'unanswered',
          studentAnswer: formatAnswerText(q, ans),
          correctAnswer: formatCorrectAnswerText(q),
          explanation: q.explanation || '',
        };
      })
      .filter(Boolean);
  }

  return payload;
}

function buildActiveAttemptPayload(quiz, attempt, serverTime = new Date()) {
  const snapById = new Map((attempt.questionSnapshot || []).map((q) => [String(q.id), q]));
  const order = (attempt.questionOrder || []).length ? attempt.questionOrder : (attempt.questionSnapshot || []).map((q) => q.id);
  const questions = order.map((qid) => snapById.get(String(qid))).filter(Boolean).map(sanitizeQuestionForStudent);
  const remainingSeconds = Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - serverTime.getTime()) / 1000));
  const isLocked = attempt.status === 'locked' || Boolean(attempt.fullscreenLocked);

  return {
    attemptId: String(attempt._id),
    status: attempt.status,
    studentName: attempt.studentName,
    studentNumber: attempt.studentNumber,
    startedAt: attempt.startedAt,
    expiresAt: attempt.expiresAt,
    serverTime,
    remainingSeconds,
    currentQuestionIndex: attempt.currentQuestionIndex || 0,
    fullscreenRequired: quiz.fullscreenRequired !== false,
    strictSecurity: quiz.strictSecurity !== false,
    fullscreenLocked: isLocked,
    lockReason: attempt.lockReason || attempt.fullscreenLockReason || '',
    lockedAt: attempt.lockedAt || null,
    lockCount: attempt.lockCount || 0,
    hasUnlockSecret: Boolean(quiz.hasUnlockSecret),
    extraTimeMinutes: attempt.extraTimeMinutes || 0,
    questions,
    answers: (attempt.answers || []).map((a) => ({
      questionId: a.questionId,
      selectedOptionIds: a.selectedOptionIds || [],
      booleanAnswer: a.booleanAnswer ?? null,
      matchingAnswers: a.matchingAnswers || [],
      savedAt: a.savedAt,
      revision: a.revision || 1,
    })),
  };
}

function assertDeviceBinding(attempt, presentedDeviceToken) {
  if (!attempt.activeDeviceBindingHash) return false; // needs re-registration (after teacher authorized rebind)
  if (!presentedDeviceToken) {
    throw new AppError(
      403,
      'DEVICE_BINDING_MISMATCH',
      'This examination is bound to another browser. Contact your teacher or examination supervisor to authorize switching browsers.',
    );
  }
  const incomingHash = hashDeviceToken(presentedDeviceToken);
  if (!safeEqualHash(attempt.activeDeviceBindingHash, incomingHash)) {
    throw new AppError(
      403,
      'DEVICE_BINDING_MISMATCH',
      'This examination is bound to another browser. Contact your teacher or examination supervisor to authorize switching browsers.',
    );
  }
  return true;
}

async function alertTeacherSecurityLock({ quiz, attempt, violationLabel, now }) {
  // Deduplicate alert bursts within 10 seconds for the same attempt
  if (attempt.lastAlertedAt && now.getTime() - new Date(attempt.lastAlertedAt).getTime() < 10_000) {
    return;
  }
  const teacherId = quiz.offering?.teacher?._id ?? quiz.offering?.teacher ?? quiz.teacher;
  if (!teacherId) return;

  const courseCode = quiz.offering?.course?.code || '';
  const courseName = quiz.offering?.course?.title || '';
  const timeStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now);

  await QuizAttempt.updateOne({ _id: attempt._id }, { $set: { lastAlertedAt: now } });

  void notifyUser(teacherId, {
    type: 'quiz_security_alert',
    title: 'EXAMINATION SECURITY ALERT',
    body: `${attempt.studentName} (${attempt.studentNumber}) · ${courseCode} · ${quiz.title} · ${violationLabel} · ${timeStr} · LOCKED`,
    actorName: attempt.studentName,
    meta: {
      quizId: String(quiz._id),
      quizCode: quiz.publicCode,
      attemptId: String(attempt._id),
      studentNumber: attempt.studentNumber,
      studentName: attempt.studentName,
      courseCode,
      courseName,
      violation: violationLabel,
      status: 'LOCKED',
      at: now.toISOString(),
      url: `/teacher/quizzes/${quiz._id}?tab=security`,
    },
  });
}

function sameRefId(a, b) {
  const idA = a && typeof a === 'object' ? (a._id ?? a.id ?? a) : a;
  const idB = b && typeof b === 'object' ? (b._id ?? b.id ?? b) : b;
  return Boolean(idA && idB && String(idA) === String(idB));
}

// Verify student eligibility for this exact quiz offering:
// 1. Explicit CourseRegistration for this offering wins (`registered` => allow; `dropped`/`withdrawn`/`cancelled` => reject).
// 2. If no CourseRegistration exists for this student yet (e.g., newly admitted student in the same
//    programme/batch/level), allow when their active Student record matches this offering's exact
//    programme, batch, category, and level.
// 3. Students registered in other offerings (e.g. a different section/course) are rejected.
async function assertStudentEligibleForQuiz(quiz, offering, student) {
  const existingReg = await CourseRegistration.findOne({
    offering: offering._id,
    student: student._id,
  })
    .select('status')
    .lean();

  if (existingReg) {
    if (existingReg.status === 'registered') return true;
  } else {
    const activeStudent = ['active', 'admitted'].includes(student.studentStatus || 'active');
    const progMatch = sameRefId(student.program, offering.program);
    const batchMatch = !offering.batch || sameRefId(student.batch, offering.batch);
    const levelMatch = !offering.level || !student.level || Number(student.level) === Number(offering.level);
    const categoryMatch = !offering.category || !student.studentCategory || student.studentCategory === offering.category;

    if (activeStudent && progMatch && batchMatch && levelMatch && categoryMatch) {
      const registeredElsewhere = await CourseRegistration.exists(
        ownFilter({
          student: student._id,
          offering: { $ne: offering._id },
        }),
      );
      if (!registeredElsewhere) return true;
    }
  }

  const meta = publicQuizMeta(quiz);
  const section = [
    meta.courseCode,
    meta.batch || (meta.category ? `${meta.category.charAt(0).toUpperCase()}${meta.category.slice(1)}` : ''),
    meta.academicYear,
    meta.term,
    meta.level ? `Level ${meta.level}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  throw new AppError(
    403,
    'STUDENT_NOT_REGISTERED',
    section
      ? `You are not registered in this course offering (${section}).`
      : 'You are not registered in this course offering.',
  );
}

// Single-field Student ID login (+ optional PIN). Course & offering come strictly from quizCode.
export async function verifyPublicQuizAccess(quizCode, { studentId, accessPin }, presentedDeviceToken = null) {
  const quiz = await loadPublicQuizByCode(quizCode, { includeSecrets: true });
  const now = new Date();
  const offering = quiz.offering;

  const normalizedStudentId = String(studentId || '').trim().toUpperCase();
  const student = await Student.findOne({ studentId: normalizedStudentId })
    .select('studentId firstName middleName lastName fullName studentStatus program batch level studentCategory')
    .lean();
  if (!student) {
    throw new AppError(401, 'INVALID_STUDENT_ID', 'No student was found with that Student ID.');
  }

  await assertStudentEligibleForQuiz(quiz, offering, student);

  // Check optional quiz access PIN
  if (quiz.hasAccessPin && quiz.accessPinHash) {
    if (!accessPin || !String(accessPin).trim()) {
      throw new AppError(401, 'ACCESS_PIN_REQUIRED', 'Enter the quiz access PIN provided by your instructor.');
    }
    const pinOk = await argon2.verify(quiz.accessPinHash, String(accessPin).trim());
    if (!pinOk) {
      throw new AppError(401, 'INVALID_ACCESS_PIN', 'The quiz access PIN is incorrect.');
    }
  }

  // Check existing attempt first so returning students can resume, see lock screen, or view result
  let existingAttempt = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id })
    .select('+activeDeviceBindingHash')
    .lean();
  if (existingAttempt) {
    existingAttempt = await finalizeAttemptIfExpired(existingAttempt, now);
    const attemptToken = signQuizAttemptToken({
      attemptId: existingAttempt._id,
      quizId: quiz._id,
      publicCode: quiz.publicCode,
      hash: quiz.publicHash,
      offeringId: offering._id,
      studentId: student._id,
      studentNumber: student.studentId,
    });

    if (['submitted', 'expired_submitted'].includes(existingAttempt.status)) {
      return {
        state: 'completed',
        quiz: publicQuizMeta(quiz),
        student: { studentNumber: student.studentId, name: studentName(student) },
        attemptToken,
        result: buildStudentResultPayload(quiz, existingAttempt),
        serverTime: now,
      };
    }

    // Active or LOCKED attempt: enforce one-active-browser device binding!
    let newDeviceToken = null;
    if (existingAttempt.activeDeviceBindingHash) {
      try {
        assertDeviceBinding(existingAttempt, presentedDeviceToken);
      } catch (err) {
        await QuizAttempt.updateOne(
          { _id: existingAttempt._id },
          {
            $push: {
              violations: {
                $each: [{ type: 'device_mismatch_blocked', detail: 'Blocked attempt resume from an unauthorized browser', at: now }],
                $slice: -300,
              },
            },
          },
        );
        throw err;
      }
    } else {
      // Teacher previously authorized device re-registration (hash cleared) -> bind this browser cleanly!
      newDeviceToken = generateDeviceToken();
      await QuizAttempt.updateOne(
        { _id: existingAttempt._id },
        {
          $set: {
            activeDeviceBindingHash: hashDeviceToken(newDeviceToken),
            activeDeviceBoundAt: now,
            lastActivityAt: now,
          },
        },
      );
    }

    return {
      state: 'resume',
      message: existingAttempt.status === 'locked'
        ? 'Your examination is currently locked. Contact your teacher to unlock.'
        : 'Your previous examination attempt was found and is ready to resume.',
      quiz: publicQuizMeta(quiz),
      student: { studentNumber: student.studentId, name: studentName(student) },
      attemptToken,
      newDeviceToken,
      attempt: buildActiveAttemptPayload(quiz, existingAttempt, now),
      serverTime: now,
    };
  }

  // No existing attempt: validate quiz is open right now.
  const eff = quizEffectiveStatus(quiz, now);
  if (eff === 'scheduled') {
    throw new AppError(403, 'QUIZ_NOT_OPEN', 'This examination has not opened yet. Please return at the scheduled opening time.');
  }
  if (eff === 'completed' || eff === 'archived' || quiz.status !== 'published') {
    throw new AppError(403, 'QUIZ_CLOSED', 'This examination is closed and no longer accepts new attempts.');
  }

  await Quiz.updateOne(
    ownFilter({ _id: quiz._id, 'loggedInStudents.student': { $ne: student._id } }),
    { $push: { loggedInStudents: { student: student._id, at: now } } },
  );

  const verifyToken = signQuizVerifyToken({
    quizId: quiz._id,
    publicCode: quiz.publicCode,
    hash: quiz.publicHash,
    offeringId: offering._id,
    studentId: student._id,
    studentNumber: student.studentId,
  });

  return {
    state: 'ready',
    quiz: publicQuizMeta(quiz),
    student: { studentNumber: student.studentId, name: studentName(student) },
    verifyToken,
    serverTime: now,
  };
}

export async function startPublicQuizAttempt(quizCode, verifyPayload, deviceInfo = {}, presentedDeviceToken = null) {
  const quiz = await loadPublicQuizByCode(quizCode);
  if (String(verifyPayload.quizId) !== String(quiz._id)) {
    throw new AppError(403, 'TOKEN_MISMATCH', 'Verification token does not match this examination.');
  }

  const now = new Date();
  const offering = quiz.offering;

  const student = await Student.findById(verifyPayload.studentId)
    .select('studentId firstName middleName lastName fullName studentStatus program batch level studentCategory')
    .lean();
  if (!student) throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student record was not found.');

  await assertStudentEligibleForQuiz(quiz, offering, student);

  let existing = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id })
    .select('+activeDeviceBindingHash')
    .lean();
  if (existing) {
    existing = await finalizeAttemptIfExpired(existing, now);
    const attemptToken = signQuizAttemptToken({
      attemptId: existing._id,
      quizId: quiz._id,
      publicCode: quiz.publicCode,
      hash: quiz.publicHash,
      offeringId: offering._id,
      studentId: student._id,
      studentNumber: student.studentId,
    });
    if (['submitted', 'expired_submitted'].includes(existing.status)) {
      return {
        state: 'completed',
        quiz: publicQuizMeta(quiz),
        attemptToken,
        result: buildStudentResultPayload(quiz, existing),
        serverTime: now,
      };
    }
    if (existing.activeDeviceBindingHash) {
      assertDeviceBinding(existing, presentedDeviceToken);
    }
    return {
      state: 'in_progress',
      resumed: true,
      quiz: publicQuizMeta(quiz),
      attemptToken,
      attempt: buildActiveAttemptPayload(quiz, existing, now),
      serverTime: now,
    };
  }

  if (!isQuizOpenForStart(quiz, now)) {
    const eff = quizEffectiveStatus(quiz, now);
    throw new AppError(
      403,
      eff === 'scheduled' ? 'QUIZ_NOT_OPEN' : 'QUIZ_CLOSED',
      eff === 'scheduled' ? 'This examination has not opened yet.' : 'This examination is closed and no longer accepts new attempts.',
    );
  }

  // Cryptographically secure per-student randomization (questions, MCQ options, matching Column B)
  const baseQuestions = (quiz.questions || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const questionOrder = quiz.randomizeQuestions !== false ? cryptoShuffle(baseQuestions.map((q) => q.id)) : baseQuestions.map((q) => q.id);

  const questionSnapshot = baseQuestions.map((q) => {
    const optionIds = (q.options || []).map((o) => o.id);
    const rightKeys = (q.matchingPairs || []).map((p) => p.rightKey);
    return {
      id: q.id,
      type: q.type,
      text: q.text,
      marks: q.marks,
      explanation: q.explanation || '',
      partialCredit: q.partialCredit !== false,
      options: (q.options || []).map((o) => ({ id: o.id, text: o.text })),
      optionOrder: quiz.randomizeOptions !== false ? cryptoShuffle(optionIds) : optionIds,
      correctOptionIds: [...(q.correctOptionIds || [])],
      correctBoolean: typeof q.correctBoolean === 'boolean' ? q.correctBoolean : null,
      matchingPairs: (q.matchingPairs || []).map((p) => ({
        id: p.id,
        rightKey: p.rightKey,
        left: p.left,
        right: p.right,
        marks: p.marks ?? null,
      })),
      rightOrder: cryptoShuffle(rightKeys),
    };
  });

  const newDeviceToken = generateDeviceToken();
  const startedAt = now;
  const expiresAt = new Date(startedAt.getTime() + Number(quiz.durationMinutes) * 60_000);

  let created;
  let racedDuplicate = false;
  try {
    created = await QuizAttempt.create({
      quiz: quiz._id,
      offering: offering._id,
      student: student._id,
      studentNumber: student.studentId,
      studentName: studentName(student),
      status: 'in_progress',
      loggedInAt: now,
      startedAt,
      expiresAt,
      currentQuestionIndex: 0,
      questionOrder,
      questionSnapshot,
      answers: [],
      maxMarks: quiz.totalMarks,
      passMarks: quiz.passMarks,
      lastActivityAt: now,
      activeDeviceBindingHash: hashDeviceToken(newDeviceToken),
      activeDeviceBoundAt: now,
      activeDeviceLabel: String(deviceInfo.deviceLabel || deviceInfo.platform || 'Desktop Browser').slice(0, 200),
      deviceInfo: {
        userAgent: String(deviceInfo.userAgent || '').slice(0, 500),
        viewportWidth: Number(deviceInfo.viewportWidth) || null,
        viewportHeight: Number(deviceInfo.viewportHeight) || null,
        platform: String(deviceInfo.platform || '').slice(0, 120),
        ip: String(deviceInfo.ip || '').slice(0, 80),
      },
    });
    created = created.toObject();
    await Quiz.updateOne(
      { _id: quiz._id },
      { $inc: { attemptCount: 1 }, $set: { allocationLocked: true } },
    );
  } catch (err) {
    if (err?.code === 11000) {
      racedDuplicate = true;
      created = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id }).select('+activeDeviceBindingHash').lean();
      if (!created) throw err;
      created = await finalizeAttemptIfExpired(created, now);
    } else {
      throw err;
    }
  }

  const attemptToken = signQuizAttemptToken({
    attemptId: created._id,
    quizId: quiz._id,
    publicCode: quiz.publicCode,
    hash: quiz.publicHash,
    offeringId: offering._id,
    studentId: student._id,
    studentNumber: student.studentId,
  });

  if (['submitted', 'expired_submitted'].includes(created.status)) {
    return {
      state: 'completed',
      quiz: publicQuizMeta(quiz),
      attemptToken,
      result: buildStudentResultPayload(quiz, created),
      serverTime: now,
    };
  }

  return {
    state: 'in_progress',
    resumed: racedDuplicate,
    quiz: publicQuizMeta(quiz),
    attemptToken,
    deviceToken: racedDuplicate ? null : newDeviceToken,
    attempt: buildActiveAttemptPayload(quiz, created, now),
    serverTime: now,
  };
}

async function loadAuthorizedAttempt(attemptId, tokenPayload, { includeQuizSecrets = false, checkDevice = true, deviceToken = null } = {}) {
  if (!mongoose.Types.ObjectId.isValid(attemptId)) {
    throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found.');
  }
  if (String(tokenPayload.attemptId) !== String(attemptId)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt.');
  }

  const attempt = await QuizAttempt.findById(attemptId).select('+activeDeviceBindingHash').lean();
  if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found.');

  if (
    String(attempt.student) !== String(tokenPayload.studentId) ||
    String(attempt.quiz) !== String(tokenPayload.quizId) ||
    String(attempt.offering) !== String(tokenPayload.offeringId)
  ) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt.');
  }

  let qQuery = Quiz.findById(attempt.quiz).populate(PUBLIC_POPULATE);
  if (includeQuizSecrets) qQuery = qQuery.select('+unlockSecretHash');
  const quiz = await qQuery.lean();
  if (!quiz) throw new AppError(404, 'QUIZ_NOT_FOUND', 'Quiz not found.');

  if (checkDevice && ['in_progress', 'locked'].includes(attempt.status) && attempt.activeDeviceBindingHash) {
    assertDeviceBinding(attempt, deviceToken);
  }

  return { attempt, quiz };
}

export async function getAttemptState(attemptId, tokenPayload, deviceToken = null) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { deviceToken });
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);

  if (['submitted', 'expired_submitted'].includes(attempt.status)) {
    return {
      state: 'completed',
      quiz: publicQuizMeta(quiz),
      result: buildStudentResultPayload(quiz, attempt),
      serverTime: now,
    };
  }

  return {
    state: 'in_progress',
    quiz: publicQuizMeta(quiz),
    attempt: buildActiveAttemptPayload(quiz, attempt, now),
    serverTime: now,
  };
}

function sanitizeAnswerForQuestion(question, payload) {
  const entry = {
    questionId: question.id,
    selectedOptionIds: [],
    booleanAnswer: null,
    matchingAnswers: [],
    savedAt: new Date(),
  };

  if (question.type === 'mcq_single') {
    const incoming = payload.selectedOptionId
      ? [String(payload.selectedOptionId)]
      : (payload.selectedOptionIds || []).map(String);
    if (incoming.length > 1) {
      throw new AppError(400, 'MCQ_SINGLE_ONLY', 'Only one answer can be selected for a multiple-choice question.');
    }
    const validIds = new Set((question.options || []).map((o) => String(o.id)));
    const filtered = incoming.filter((id) => validIds.has(id));
    entry.selectedOptionIds = filtered.slice(0, 1);
  } else if (question.type === 'mcq_multiple') {
    // Legacy historical attempts only
    const validIds = new Set((question.options || []).map((o) => String(o.id)));
    entry.selectedOptionIds = [...new Set((payload.selectedOptionIds || []).map(String).filter((id) => validIds.has(id)))];
  } else if (question.type === 'true_false') {
    entry.booleanAnswer = typeof payload.booleanAnswer === 'boolean' ? payload.booleanAnswer : null;
  } else if (question.type === 'matching') {
    const validLeft = new Set((question.matchingPairs || []).map((p) => String(p.id)));
    const validRight = new Set((question.matchingPairs || []).map((p) => String(p.rightKey)));
    const seenLeft = new Set();
    const seenRight = new Set();
    const cleaned = [];
    for (const m of payload.matchingAnswers || []) {
      const leftId = String(m?.leftId || '');
      const rightKey = String(m?.rightKey || '');
      if (!validLeft.has(leftId) || !validRight.has(rightKey) || seenLeft.has(leftId) || seenRight.has(rightKey)) continue;
      seenLeft.add(leftId);
      seenRight.add(rightKey);
      cleaned.push({ leftId, rightKey });
    }
    entry.matchingAnswers = cleaned;
  }
  return entry;
}

export async function saveAttemptAnswer(attemptId, questionId, payload, tokenPayload, deviceToken = null) {
  const { attempt: rawAttempt } = await loadAuthorizedAttempt(attemptId, tokenPayload, { deviceToken });
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);

  if (['submitted', 'expired_submitted'].includes(attempt.status)) {
    throw new AppError(
      409,
      attempt.status === 'expired_submitted' ? 'ATTEMPT_EXPIRED' : 'ATTEMPT_SUBMITTED',
      attempt.status === 'expired_submitted'
        ? 'Time has expired and your examination has been automatically submitted.'
        : 'This examination has already been submitted and answers are locked.',
    );
  }
  if (attempt.status === 'locked' || attempt.fullscreenLocked) {
    throw new AppError(423, 'EXAM_LOCKED', 'Your examination is locked. Contact your teacher or examination supervisor to unlock.');
  }

  const question = (attempt.questionSnapshot || []).find((q) => String(q.id) === String(questionId));
  if (!question) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found in this attempt.');

  const sanitized = sanitizeAnswerForQuestion(question, payload);
  const existingAnswer = (attempt.answers || []).find((a) => String(a.questionId) === String(questionId));
  const hasClientRev = Number.isInteger(payload.clientRevision) && payload.clientRevision > 0;

  if (hasClientRev && existingAnswer && payload.clientRevision <= existingAnswer.revision) {
    return {
      saved: true,
      staleIgnored: true,
      questionId: question.id,
      savedAt: existingAnswer.savedAt,
      revision: existingAnswer.revision,
      serverTime: now,
      remainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - now.getTime()) / 1000)),
    };
  }

  const nextRevision = hasClientRev
    ? Math.max((existingAnswer?.revision || 0) + 1, payload.clientRevision)
    : (existingAnswer?.revision || 0) + 1;
  sanitized.revision = nextRevision;

  const updateFilter = existingAnswer
    ? {
        _id: attempt._id,
        status: 'in_progress',
        expiresAt: { $gt: now },
        answers: { $elemMatch: { questionId: question.id, revision: { $lt: nextRevision } } },
      }
    : {
        _id: attempt._id,
        status: 'in_progress',
        expiresAt: { $gt: now },
        'answers.questionId': question.id,
      };

  const updateResult = await QuizAttempt.updateOne(ownFilter(updateFilter), {
    $set: {
      'answers.$': sanitized,
      lastActivityAt: now,
      ...(Number.isInteger(payload.currentQuestionIndex) ? { currentQuestionIndex: Math.max(0, payload.currentQuestionIndex) } : {}),
    },
  });

  if (updateResult.matchedCount === 0) {
    const pushResult = await QuizAttempt.updateOne(
      ownFilter({ _id: attempt._id, status: 'in_progress', expiresAt: { $gt: now }, 'answers.questionId': { $ne: question.id } }),
      {
        $push: { answers: sanitized },
        $set: {
          lastActivityAt: now,
          ...(Number.isInteger(payload.currentQuestionIndex) ? { currentQuestionIndex: Math.max(0, payload.currentQuestionIndex) } : {}),
        },
      },
    );
    if (pushResult.matchedCount === 0) {
      const latest = await QuizAttempt.findById(attempt._id).select('status expiresAt answers').lean();
      if (!latest || ['submitted', 'expired_submitted'].includes(latest.status) || new Date(latest.expiresAt) <= now) {
        await finalizeAttemptIfExpired(attempt, now);
        throw new AppError(409, 'ATTEMPT_EXPIRED', 'Time has expired and your examination has been automatically submitted.');
      }
      if (latest.status === 'locked') {
        throw new AppError(423, 'EXAM_LOCKED', 'Your examination is locked. Contact your teacher to unlock.');
      }
      const winner = (latest.answers || []).find((a) => String(a.questionId) === String(questionId));
      return {
        saved: true,
        staleIgnored: true,
        questionId: question.id,
        savedAt: winner?.savedAt || now,
        revision: winner?.revision || nextRevision,
        serverTime: now,
        remainingSeconds: Math.max(0, Math.floor((new Date(latest.expiresAt).getTime() - now.getTime()) / 1000)),
      };
    }
  }

  return {
    saved: true,
    questionId: question.id,
    savedAt: sanitized.savedAt,
    revision: sanitized.revision,
    serverTime: now,
    remainingSeconds: Math.max(0, Math.floor((new Date(attempt.expiresAt).getTime() - now.getTime()) / 1000)),
  };
}

export async function saveAttemptAnswersBulk(attemptId, items, tokenPayload, deviceToken = null) {
  const results = [];
  for (const item of items || []) {
    try {
      const res = await saveAttemptAnswer(attemptId, item.questionId, item, tokenPayload, deviceToken);
      results.push(res);
    } catch (err) {
      if (['ATTEMPT_EXPIRED', 'ATTEMPT_SUBMITTED', 'EXAM_LOCKED', 'DEVICE_BINDING_MISMATCH'].includes(err?.code)) throw err;
    }
  }
  return { savedCount: results.length, results };
}

export async function recordAttemptSecurityEvent(attemptId, payload, tokenPayload, deviceToken = null) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { deviceToken });
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);
  if (['submitted', 'expired_submitted'].includes(attempt.status)) {
    return { recorded: false, status: attempt.status };
  }

  const strictMode = quiz.strictSecurity !== false || quiz.fullscreenRequired !== false;
  const shouldLock = strictMode && LOCKING_VIOLATIONS.has(payload.type);
  const violationLabel = VIOLATION_HUMAN_LABELS[payload.type] || payload.detail || payload.type;
  const wasLocked = attempt.status === 'locked' || Boolean(attempt.fullscreenLocked);

  const update = {
    $push: {
      violations: {
        $each: [
          {
            type: payload.type,
            detail: String(payload.detail || violationLabel).slice(0, 500),
            at: now,
            meta: payload.meta || null,
          },
        ],
        $slice: -300,
      },
    },
    $set: { lastActivityAt: now },
  };

  if (payload.type === 'fullscreen_exit' || payload.type === 'escape_pressed' || payload.type === 'f11_pressed') {
    update.$inc = { ...(update.$inc || {}), fullscreenViolationCount: 1 };
  }
  if (payload.type === 'connection_lost') {
    update.$inc = { ...(update.$inc || {}), connectionDropCount: 1 };
  }
  if (shouldLock) {
    update.$set.status = 'locked';
    update.$set.fullscreenLocked = true;
    update.$set.lockReason = `Locked due to security violation: ${violationLabel}`;
    update.$set.fullscreenLockReason = update.$set.lockReason;
    if (!wasLocked) {
      update.$set.lockedAt = now;
      update.$inc = { ...(update.$inc || {}), lockCount: 1 };
    }
  }

  await QuizAttempt.updateOne(ownFilter({ _id: attempt._id, status: { $in: ['in_progress', 'locked'] } }), update);

  if (shouldLock && !wasLocked) {
    await alertTeacherSecurityLock({ quiz, attempt, violationLabel, now });
  }

  return {
    recorded: true,
    locked: shouldLock || wasLocked,
    fullscreenLocked: shouldLock || wasLocked,
    lockReason: shouldLock ? `Locked due to security violation: ${violationLabel}` : (attempt.lockReason || ''),
  };
}

export async function unlockAttemptFullscreen(attemptId, secret, tokenPayload, deviceToken = null) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { includeQuizSecrets: true, deviceToken });
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);
  if (['submitted', 'expired_submitted'].includes(attempt.status)) {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'This examination is no longer active.');
  }

  if (quiz.hasUnlockSecret && quiz.unlockSecretHash) {
    const ok = await argon2.verify(quiz.unlockSecretHash, String(secret || '').trim());
    if (!ok) {
      await QuizAttempt.updateOne(
        { _id: attempt._id },
        {
          $push: { violations: { $each: [{ type: 'unlock_failed', detail: 'Incorrect teacher unlock code entered', at: now }], $slice: -300 } },
          $set: { lastActivityAt: now },
        },
      );
      throw new AppError(401, 'UNLOCK_SECRET_INVALID', 'The teacher unlock code is incorrect.');
    }
  }

  await QuizAttempt.updateOne(
    { _id: attempt._id },
    {
      $set: {
        status: 'in_progress',
        fullscreenLocked: false,
        fullscreenLockReason: '',
        lockReason: '',
        lastActivityAt: now,
      },
      $push: {
        unlockHistory: { at: now, reason: 'Teacher secret verified', violationType: attempt.lockReason || '', bySecret: Boolean(quiz.hasUnlockSecret) },
        violations: { $each: [{ type: 'unlock_succeeded', detail: 'Teacher unlocked examination session', at: now }], $slice: -300 },
      },
    },
  );
  return { unlocked: true, status: 'in_progress', expiresAt: attempt.expiresAt };
}

export async function submitPublicQuizAttempt(attemptId, tokenPayload, deviceToken = null) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { deviceToken });
  const now = new Date();

  if (['submitted', 'expired_submitted'].includes(rawAttempt.status)) {
    return {
      alreadySubmitted: true,
      releaseDevice: true,
      quiz: publicQuizMeta(quiz),
      result: buildStudentResultPayload(quiz, rawAttempt),
    };
  }

  const isExpired = new Date(rawAttempt.expiresAt) <= now;
  // Cannot manually submit while security-locked; only auto-submit when expired.
  if (!isExpired && (rawAttempt.status === 'locked' || rawAttempt.fullscreenLocked)) {
    throw new AppError(423, 'EXAM_LOCKED', 'Your examination is locked. Contact your teacher to unlock before submitting.');
  }

  const finalStatus = isExpired ? 'expired_submitted' : 'submitted';
  const scored = scoreAttempt({
    questions: rawAttempt.questionSnapshot || [],
    answers: rawAttempt.answers || [],
    passMarks: rawAttempt.passMarks,
    maxMarks: rawAttempt.maxMarks,
  });

  const updated = await QuizAttempt.findOneAndUpdate(
    ownFilter({ _id: rawAttempt._id, status: { $in: ['in_progress', 'locked'] } }),
    {
      $set: {
        status: finalStatus,
        submittedAt: now,
        lastActivityAt: now,
        fullscreenLocked: false,
        lockReason: '',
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
    await Quiz.updateOne({ _id: quiz._id }, { $inc: { completedAttemptCount: 1 } });
    // Auto-sync into CourseMarkPolicy if finalized & all closed
    const policy = await CourseMarkPolicy.findOne({ offering: quiz.offering?._id ?? quiz.offering }).lean();
    if (policy?.quizzesFinalized) {
      void syncCourseMarksForOffering(quiz.offering?._id ?? quiz.offering, { write: true }).catch(() => {});
    }
    return {
      alreadySubmitted: false,
      releaseDevice: true,
      quiz: publicQuizMeta(quiz),
      result: buildStudentResultPayload(quiz, updated),
    };
  }

  const refetched = await QuizAttempt.findById(rawAttempt._id).lean();
  return {
    alreadySubmitted: true,
    releaseDevice: true,
    quiz: publicQuizMeta(quiz),
    result: buildStudentResultPayload(quiz, refetched),
  };
}

export async function getStudentResultPdf(attemptId, tokenPayload) {
  // Completed results do not require active device cookie (device released upon submit)
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { checkDevice: false });
  const attempt = await finalizeAttemptIfExpired(rawAttempt, new Date());
  if (!['submitted', 'expired_submitted'].includes(attempt.status)) {
    throw new AppError(409, 'ATTEMPT_NOT_SUBMITTED', 'Submit the examination before downloading your result report.');
  }
  const buffer = await generateStudentQuizResultPdf({
    quiz,
    attempt,
    offering: quiz.offering,
  });
  const safeCode = String(quiz.publicCode || 'quiz').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 40);
  return {
    buffer,
    filename: `result-${attempt.studentNumber}-${safeCode}.pdf`,
  };
}
