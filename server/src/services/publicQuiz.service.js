import argon2 from 'argon2';
import mongoose from 'mongoose';
import { Quiz, quizEffectiveStatus, isQuizOpenForStart } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { CourseRegistration } from '../models/Offering.js';
import { Student } from '../models/Student.js';
import { AppError } from '../utils/AppError.js';
import { ownFilter } from './registrar.helpers.js';
import { ASSIGNMENT_POPULATE, studentName } from './teacherScope.service.js';
import { scoreAttempt, sanitizeQuestionForStudent, formatAnswerText, formatCorrectAnswerText } from './quizScoring.service.js';
import { signQuizVerifyToken, signQuizAttemptToken } from './quizToken.service.js';
import { generateStudentQuizResultPdf } from './quizPdf.service.js';

function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const PUBLIC_POPULATE = {
  path: 'offering',
  populate: [...ASSIGNMENT_POPULATE, { path: 'teacher', select: 'name email' }],
};

async function loadPublicQuiz(quizId, hash, { includeSecrets = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(quizId) || !/^[a-f0-9]{32}$/i.test(String(hash || ''))) {
    throw new AppError(404, 'QUIZ_NOT_FOUND', 'That quiz link is not valid.');
  }
  let query = Quiz.findOne({ _id: quizId, publicHash: String(hash).toLowerCase() }).populate(PUBLIC_POPULATE);
  if (includeSecrets) query = query.select('+unlockSecretHash +accessPinHash');
  const quiz = await query.lean();
  if (!quiz || quiz.status === 'draft') {
    throw new AppError(404, 'QUIZ_NOT_FOUND', 'That quiz link is not available.');
  }
  return quiz;
}

function publicQuizMeta(quiz) {
  const offering = quiz.offering && typeof quiz.offering === 'object' ? quiz.offering : null;
  const eff = quizEffectiveStatus(quiz);
  return {
    id: String(quiz._id),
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
    hasUnlockSecret: Boolean(quiz.hasUnlockSecret),
    requiresAccessPin: Boolean(quiz.hasAccessPin),
    showResultsImmediately: quiz.showResultsImmediately !== false,
    showCorrectAnswers: Boolean(quiz.showCorrectAnswers),
  };
}

export async function getPublicQuizMeta(quizId, hash) {
  const quiz = await loadPublicQuiz(quizId, hash);
  return { quiz: publicQuizMeta(quiz), serverTime: new Date() };
}

export async function finalizeAttemptIfExpired(attemptDocOrLean, now = new Date()) {
  if (!attemptDocOrLean || attemptDocOrLean.status !== 'in_progress') return attemptDocOrLean;
  if (new Date(attemptDocOrLean.expiresAt) > now) return attemptDocOrLean;

  const scored = scoreAttempt({
    questions: attemptDocOrLean.questionSnapshot || [],
    answers: attemptDocOrLean.answers || [],
    passMarks: attemptDocOrLean.passMarks,
    maxMarks: attemptDocOrLean.maxMarks,
  });

  const updated = await QuizAttempt.findOneAndUpdate(
    { _id: attemptDocOrLean._id, status: 'in_progress' },
    {
      $set: {
        status: 'expired_submitted',
        submittedAt: now,
        lastActivityAt: now,
        fullscreenLocked: false,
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
    { new: true },
  ).lean();

  if (updated) {
    await Quiz.updateOne({ _id: updated.quiz }, { $inc: { completedAttemptCount: 1 } });
    return updated;
  }
  return QuizAttempt.findById(attemptDocOrLean._id).lean();
}

function buildStudentResultPayload(quiz, attempt) {
  const showResults = quiz.showResultsImmediately !== false;
  const showAnswers = Boolean(quiz.showCorrectAnswers);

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

  if (showAnswers && showResults) {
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
    fullscreenLocked: Boolean(attempt.fullscreenLocked),
    fullscreenLockReason: attempt.fullscreenLockReason || '',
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

export async function verifyPublicQuizAccess(quizId, hash, { studentId, courseCode, accessPin }) {
  const quiz = await loadPublicQuiz(quizId, hash, { includeSecrets: true });
  const now = new Date();
  const offering = quiz.offering;
  const expectedCourseCode = String(offering?.course?.code || '').trim().toUpperCase();
  const submittedCourseCode = String(courseCode || '').trim().toUpperCase();

  if (!expectedCourseCode || submittedCourseCode !== expectedCourseCode) {
    throw new AppError(401, 'INVALID_COURSE_CODE', 'The course code does not match this examination.');
  }

  const normalizedStudentId = String(studentId || '').trim().toUpperCase();
  const student = await Student.findOne({ studentId: normalizedStudentId })
    .select('studentId firstName middleName lastName fullName studentStatus')
    .lean();
  if (!student) {
    throw new AppError(401, 'INVALID_STUDENT_ID', 'No student was found with that Student ID.');
  }

  // Strictly match against this exact offering — never another offering with the same course code.
  const registration = await CourseRegistration.findOne({
    offering: offering._id,
    student: student._id,
    status: 'registered',
  })
    .select('_id')
    .lean();
  if (!registration) {
    throw new AppError(403, 'STUDENT_NOT_REGISTERED', 'You are not registered in this course offering.');
  }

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

  // Check existing attempt first so returning students can resume or view their result even after close!
  let existingAttempt = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id }).lean();
  if (existingAttempt) {
    existingAttempt = await finalizeAttemptIfExpired(existingAttempt, now);
    const attemptToken = signQuizAttemptToken({
      attemptId: existingAttempt._id,
      quizId: quiz._id,
      hash: quiz.publicHash,
      offeringId: offering._id,
      studentId: student._id,
      studentNumber: student.studentId,
    });

    if (existingAttempt.status !== 'in_progress') {
      return {
        state: 'completed',
        quiz: publicQuizMeta(quiz),
        student: { id: String(student._id), studentNumber: student.studentId, name: studentName(student) },
        attemptToken,
        result: buildStudentResultPayload(quiz, existingAttempt),
        serverTime: now,
      };
    }

    return {
      state: 'resume',
      message: 'Your previous examination attempt was found and is ready to resume.',
      quiz: publicQuizMeta(quiz),
      student: { id: String(student._id), studentNumber: student.studentId, name: studentName(student) },
      attemptToken,
      attempt: buildActiveAttemptPayload(quiz, existingAttempt, now),
      serverTime: now,
    };
  }

  // No existing attempt: validate quiz is open right now.
  const eff = quizEffectiveStatus(quiz, now);
  if (eff === 'scheduled') {
    throw new AppError(
      403,
      'QUIZ_NOT_OPEN',
      'This examination has not opened yet. Please return at the scheduled opening time.',
    );
  }
  if (eff === 'completed' || eff === 'archived' || quiz.status !== 'published') {
    throw new AppError(403, 'QUIZ_CLOSED', 'This examination is closed and no longer accepts new attempts.');
  }

  // Record login timestamp for live monitoring
  await Quiz.updateOne(
    ownFilter({ _id: quiz._id, 'loggedInStudents.student': { $ne: student._id } }),
    { $push: { loggedInStudents: { student: student._id, at: now } } },
  );

  const verifyToken = signQuizVerifyToken({
    quizId: quiz._id,
    hash: quiz.publicHash,
    offeringId: offering._id,
    studentId: student._id,
    studentNumber: student.studentId,
  });

  return {
    state: 'ready',
    quiz: publicQuizMeta(quiz),
    student: { id: String(student._id), studentNumber: student.studentId, name: studentName(student) },
    verifyToken,
    serverTime: now,
  };
}

export async function startPublicQuizAttempt(quizId, hash, verifyPayload, deviceInfo = {}) {
  const quiz = await loadPublicQuiz(quizId, hash);
  if (String(verifyPayload.quizId) !== String(quiz._id) || String(verifyPayload.hash) !== String(quiz.publicHash)) {
    throw new AppError(403, 'TOKEN_MISMATCH', 'Verification token does not match this quiz.');
  }

  const now = new Date();
  const offering = quiz.offering;

  const student = await Student.findById(verifyPayload.studentId)
    .select('studentId firstName middleName lastName fullName')
    .lean();
  if (!student) throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student record was not found.');

  // Double-check enrollment at start time
  const registration = await CourseRegistration.findOne({
    offering: offering._id,
    student: student._id,
    status: 'registered',
  })
    .select('_id')
    .lean();
  if (!registration) {
    throw new AppError(403, 'STUDENT_NOT_REGISTERED', 'You are not registered in this course offering.');
  }

  // Return existing attempt if already started (never create a duplicate or restart timer!)
  let existing = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id }).lean();
  if (existing) {
    existing = await finalizeAttemptIfExpired(existing, now);
    const attemptToken = signQuizAttemptToken({
      attemptId: existing._id,
      quizId: quiz._id,
      hash: quiz.publicHash,
      offeringId: offering._id,
      studentId: student._id,
      studentNumber: student.studentId,
    });
    if (existing.status !== 'in_progress') {
      return {
        state: 'completed',
        quiz: publicQuizMeta(quiz),
        attemptToken,
        result: buildStudentResultPayload(quiz, existing),
        serverTime: now,
      };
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
      eff === 'scheduled'
        ? 'This examination has not opened yet.'
        : 'This examination is closed and no longer accepts new attempts.',
    );
  }

  // Build immutable question snapshot with randomized orders if configured
  const baseQuestions = (quiz.questions || []).slice().sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const questionOrder = quiz.randomizeQuestions ? shuffle(baseQuestions.map((q) => q.id)) : baseQuestions.map((q) => q.id);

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
      optionOrder: quiz.randomizeOptions ? shuffle(optionIds) : optionIds,
      correctOptionIds: [...(q.correctOptionIds || [])],
      correctBoolean: typeof q.correctBoolean === 'boolean' ? q.correctBoolean : null,
      matchingPairs: (q.matchingPairs || []).map((p) => ({
        id: p.id,
        rightKey: p.rightKey,
        left: p.left,
        right: p.right,
      })),
      // Always shuffle matching right column so options aren't aligned row-for-row!
      rightOrder: shuffle(rightKeys),
    };
  });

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
    // Handle race condition where student clicked START QUIZ twice simultaneously
    if (err?.code === 11000) {
      racedDuplicate = true;
      created = await QuizAttempt.findOne({ quiz: quiz._id, student: student._id }).lean();
      if (!created) throw err;
      created = await finalizeAttemptIfExpired(created, now);
    } else {
      throw err;
    }
  }

  const attemptToken = signQuizAttemptToken({
    attemptId: created._id,
    quizId: quiz._id,
    hash: quiz.publicHash,
    offeringId: offering._id,
    studentId: student._id,
    studentNumber: student.studentId,
  });

  if (created.status !== 'in_progress') {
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
    attempt: buildActiveAttemptPayload(quiz, created, now),
    serverTime: now,
  };
}

async function loadAuthorizedAttempt(attemptId, tokenPayload, { includeQuizSecrets = false } = {}) {
  if (!mongoose.Types.ObjectId.isValid(attemptId)) {
    throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found.');
  }
  if (String(tokenPayload.attemptId) !== String(attemptId)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this examination attempt.');
  }

  const attempt = await QuizAttempt.findById(attemptId).lean();
  if (!attempt) throw new AppError(404, 'ATTEMPT_NOT_FOUND', 'Attempt not found.');

  // Strict ownership check against the verified attempt token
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

  // Verify the token's public hash still matches the quiz
  if (tokenPayload.hash && String(quiz.publicHash || '').toLowerCase() !== String(tokenPayload.hash).toLowerCase()) {
    throw new AppError(403, 'FORBIDDEN', 'Your session link is no longer valid for this examination.');
  }

  return { attempt, quiz };
}

export async function getAttemptState(attemptId, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload);
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);

  if (attempt.status !== 'in_progress') {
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
    const validIds = new Set((question.options || []).map((o) => String(o.id)));
    const ids = (payload.selectedOptionIds || []).map(String).filter((id) => validIds.has(id));
    entry.selectedOptionIds = ids.slice(0, 1);
  } else if (question.type === 'mcq_multiple') {
    const validIds = new Set((question.options || []).map((o) => String(o.id)));
    entry.selectedOptionIds = [...new Set((payload.selectedOptionIds || []).map(String).filter((id) => validIds.has(id)))];
  } else if (question.type === 'true_false') {
    entry.booleanAnswer = typeof payload.booleanAnswer === 'boolean' ? payload.booleanAnswer : null;
  } else if (question.type === 'matching') {
    const validLeft = new Set((question.matchingPairs || []).map((p) => String(p.id)));
    const validRight = new Set((question.matchingPairs || []).map((p) => String(p.rightKey)));
    const seenLeft = new Set();
    const cleaned = [];
    for (const m of payload.matchingAnswers || []) {
      const leftId = String(m?.leftId || '');
      const rightKey = String(m?.rightKey || '');
      if (!validLeft.has(leftId) || !validRight.has(rightKey) || seenLeft.has(leftId)) continue;
      seenLeft.add(leftId);
      cleaned.push({ leftId, rightKey });
    }
    entry.matchingAnswers = cleaned;
  }
  return entry;
}

export async function saveAttemptAnswer(attemptId, questionId, payload, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload);
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);

  if (attempt.status !== 'in_progress') {
    throw new AppError(
      409,
      attempt.status === 'expired_submitted' ? 'ATTEMPT_EXPIRED' : 'ATTEMPT_SUBMITTED',
      attempt.status === 'expired_submitted'
        ? 'Time has expired and your examination has been automatically submitted.'
        : 'This examination has already been submitted and answers are locked.',
    );
  }
  if (attempt.fullscreenLocked) {
    throw new AppError(423, 'FULLSCREEN_LOCKED', 'The examination is locked until an invigilator unlocks fullscreen mode.');
  }

  const question = (attempt.questionSnapshot || []).find((q) => String(q.id) === String(questionId));
  if (!question) throw new AppError(404, 'QUESTION_NOT_FOUND', 'Question not found in this attempt.');

  const sanitized = sanitizeAnswerForQuestion(question, payload);
  const existingAnswer = (attempt.answers || []).find((a) => String(a.questionId) === String(questionId));
  const hasClientRev = Number.isInteger(payload.clientRevision) && payload.clientRevision > 0;

  // Reject stale or duplicate replayed writes (<=) so offline queues never overwrite newer server state.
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

  // Atomic update guarding status + expiresAt + strictly newer revision at write time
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
    // Either answer doesn't exist yet, a newer revision won concurrently, or attempt expired/submitted.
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
      if (!latest || latest.status !== 'in_progress' || new Date(latest.expiresAt) <= now) {
        await finalizeAttemptIfExpired(attempt, now);
        throw new AppError(409, 'ATTEMPT_EXPIRED', 'Time has expired and your examination has been automatically submitted.');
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

export async function saveAttemptAnswersBulk(attemptId, items, tokenPayload) {
  const results = [];
  for (const item of items || []) {
    try {
      const res = await saveAttemptAnswer(attemptId, item.questionId, item, tokenPayload);
      results.push(res);
    } catch (err) {
      if (['ATTEMPT_EXPIRED', 'ATTEMPT_SUBMITTED', 'FULLSCREEN_LOCKED'].includes(err?.code)) throw err;
    }
  }
  return { savedCount: results.length, results };
}

export async function recordAttemptSecurityEvent(attemptId, payload, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload);
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);
  if (attempt.status !== 'in_progress') {
    return { recorded: false, status: attempt.status };
  }

  const update = {
    $push: {
      violations: {
        $each: [
          {
            type: payload.type,
            detail: String(payload.detail || '').slice(0, 500),
            at: now,
            meta: payload.meta || null,
          },
        ],
        $slice: -300,
      },
    },
    $set: { lastActivityAt: now },
  };

  if (payload.type === 'fullscreen_exit' && quiz.fullscreenRequired !== false) {
    update.$inc = { fullscreenViolationCount: 1 };
    update.$set.fullscreenLocked = true;
    update.$set.fullscreenLockReason = 'Fullscreen mode was exited. Enter the teacher unlock secret to continue.';
  }
  if (payload.type === 'connection_lost') {
    update.$inc = { ...(update.$inc || {}), connectionDropCount: 1 };
  }

  await QuizAttempt.updateOne({ _id: attempt._id, status: 'in_progress' }, update);
  return {
    recorded: true,
    fullscreenLocked: Boolean(payload.type === 'fullscreen_exit' && quiz.fullscreenRequired !== false) || Boolean(attempt.fullscreenLocked),
  };
}

export async function unlockAttemptFullscreen(attemptId, secret, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload, { includeQuizSecrets: true });
  const now = new Date();
  const attempt = await finalizeAttemptIfExpired(rawAttempt, now);
  if (attempt.status !== 'in_progress') {
    throw new AppError(409, 'ATTEMPT_CLOSED', 'This examination is no longer active.');
  }
  if (!quiz.hasUnlockSecret || !quiz.unlockSecretHash) {
    // No secret configured by teacher: allow unlocking directly after recording event.
    await QuizAttempt.updateOne(
      { _id: attempt._id },
      {
        $set: { fullscreenLocked: false, fullscreenLockReason: '', lastActivityAt: now },
        $push: { violations: { type: 'unlock_succeeded', detail: 'Unlocked (no secret configured)', at: now } },
      },
    );
    return { unlocked: true };
  }

  const ok = await argon2.verify(quiz.unlockSecretHash, String(secret || '').trim());
  if (!ok) {
    await QuizAttempt.updateOne(
      { _id: attempt._id },
      {
        $push: { violations: { type: 'unlock_failed', detail: 'Incorrect teacher unlock secret entered', at: now } },
        $set: { lastActivityAt: now },
      },
    );
    throw new AppError(401, 'UNLOCK_SECRET_INVALID', 'The invigilator unlock code is incorrect.');
  }

  await QuizAttempt.updateOne(
    { _id: attempt._id },
    {
      $set: { fullscreenLocked: false, fullscreenLockReason: '', lastActivityAt: now },
      $push: { violations: { type: 'unlock_succeeded', detail: 'Invigilator unlocked fullscreen mode', at: now } },
    },
  );
  return { unlocked: true };
}

export async function submitPublicQuizAttempt(attemptId, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload);
  const now = new Date();

  if (rawAttempt.status !== 'in_progress') {
    // Idempotent: return existing result safely without double-counting
    return {
      alreadySubmitted: true,
      quiz: publicQuizMeta(quiz),
      result: buildStudentResultPayload(quiz, rawAttempt),
    };
  }

  const isExpired = new Date(rawAttempt.expiresAt) <= now;
  const finalStatus = isExpired ? 'expired_submitted' : 'submitted';

  const scored = scoreAttempt({
    questions: rawAttempt.questionSnapshot || [],
    answers: rawAttempt.answers || [],
    passMarks: rawAttempt.passMarks,
    maxMarks: rawAttempt.maxMarks,
  });

  const updated = await QuizAttempt.findOneAndUpdate(
    { _id: rawAttempt._id, status: 'in_progress' },
    {
      $set: {
        status: finalStatus,
        submittedAt: now,
        lastActivityAt: now,
        fullscreenLocked: false,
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
    { new: true },
  ).lean();

  if (updated) {
    await Quiz.updateOne({ _id: quiz._id }, { $inc: { completedAttemptCount: 1 } });
    return {
      alreadySubmitted: false,
      quiz: publicQuizMeta(quiz),
      result: buildStudentResultPayload(quiz, updated),
    };
  }

  const refetched = await QuizAttempt.findById(rawAttempt._id).lean();
  return {
    alreadySubmitted: true,
    quiz: publicQuizMeta(quiz),
    result: buildStudentResultPayload(quiz, refetched),
  };
}

export async function getStudentResultPdf(attemptId, tokenPayload) {
  const { attempt: rawAttempt, quiz } = await loadAuthorizedAttempt(attemptId, tokenPayload);
  const attempt = await finalizeAttemptIfExpired(rawAttempt, new Date());
  if (attempt.status === 'in_progress') {
    throw new AppError(409, 'ATTEMPT_NOT_SUBMITTED', 'Submit the examination before downloading your result report.');
  }
  const buffer = await generateStudentQuizResultPdf({
    quiz,
    attempt,
    offering: quiz.offering,
  });
  const safeTitle = String(quiz.title || 'quiz').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 40);
  return {
    buffer,
    filename: `result-${attempt.studentNumber}-${safeTitle}.pdf`,
  };
}
