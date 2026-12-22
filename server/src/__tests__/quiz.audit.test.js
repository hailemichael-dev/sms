import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { createApp } from '../app.js';
import { User } from '../models/User.js';
import { Session } from '../models/Session.js';
import { Department, Program, Course, AcademicYear, Batch } from '../models/AcademicStructure.js';
import { CourseOffering, CourseRegistration } from '../models/Offering.js';
import { Student } from '../models/Student.js';
import { CourseMarkPolicy } from '../models/CourseMarkPolicy.js';
import { GradingPolicy, Result } from '../models/Records.js';
import { Quiz } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { TeacherProgramAssignment } from '../models/Teaching.js';
import { signAccess } from '../services/token.service.js';
import { signQuizAttemptToken, signQuizVerifyToken } from '../services/quizToken.service.js';

let mongo;
let app;

const CSRF = { 'X-Requested-With': 'sms-web' };
const future = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

async function makeUser(role, email, name = `${role} User`) {
  return User.create({
    name,
    email,
    passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$test$test',
    role,
    status: 'active',
    emailVerified: true,
  });
}

async function makeToken(user) {
  const session = await Session.create({
    userId: user._id,
    deviceId: `audit-${user._id}-${crypto.randomBytes(3).toString('hex')}`,
    refreshHash: crypto.randomBytes(24).toString('hex'),
    expiresAt: future(),
    absoluteExpiresAt: future(),
  });
  return signAccess(user, session._id);
}

async function makeBase(tag) {
  const department = await Department.create({ code: `D${tag}`, name: `Department ${tag}` });
  const program = await Program.create({
    code: `P${tag}`,
    name: `Program ${tag}`,
    department: department._id,
    qualificationType: 'degree',
    durationYears: 4,
  });
  const academicYear = await AcademicYear.findOneAndUpdate(
    { label: '2026/27' },
    {
      $setOnInsert: {
        label: '2026/27',
        startDate: new Date('2026-09-01'),
        endDate: new Date('2027-06-30'),
        status: 'active',
        isCurrent: true,
      },
    },
    { upsert: true, new: true },
  );
  const batch = await Batch.create({
    code: `B${tag}`,
    name: `Batch ${tag}`,
    program: program._id,
    department: department._id,
    admissionAcademicYear: academicYear._id,
    currentLevel: 1,
  });
  return { department, program, academicYear, batch };
}

async function makeOffering({ teacher, base, code, title, creditHours = 3, term = 'Semester I', academicYear = null }) {
  const course = await Course.create({
    code,
    title,
    department: base.department._id,
    creditHours,
  });
  const offering = await CourseOffering.create({
    course: course._id,
    program: base.program._id,
    department: base.department._id,
    academicYear: (academicYear || base.academicYear)._id,
    term,
    level: 1,
    creditHours,
    teacher: teacher._id,
    status: 'open',
    assessmentMode: 'numeric',
  });
  return { course, offering };
}

async function makeStudent(base, studentId, firstName, lastName) {
  return Student.create({
    studentId,
    firstName,
    lastName,
    sex: 'female',
    department: base.department._id,
    program: base.program._id,
    qualificationType: 'degree',
    batch: base.batch._id,
    level: 1,
    studentCategory: 'regular',
    enrollmentStatus: 'active',
    studentStatus: 'active',
  });
}

async function registerStudent(student, offering, course, academicYear) {
  return CourseRegistration.create({
    student: student._id,
    offering: offering._id,
    course: course._id,
    academicYear: academicYear._id,
    term: offering.term,
    creditHours: offering.creditHours,
    status: 'registered',
  });
}

async function makePolicy(offering, teacher, quizWeight = 50) {
  const rest = 100 - quizWeight;
  return CourseMarkPolicy.create({
    offering: offering._id,
    teacher: teacher._id,
    weights: { assignment: Math.floor(rest / 2), project: rest - Math.floor(rest / 2), quizzes: quizWeight, bonus: 0, attendance: 0, presentation: 0 },
  });
}

function fiveQuestions(totalEach = 2) {
  return Array.from({ length: 5 }, (_, i) => ({
    id: `q${i + 1}`,
    order: i,
    type: 'true_false',
    text: `Statement ${i + 1}`,
    marks: totalEach,
    correctBoolean: true,
  }));
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Quiz.init(), QuizAttempt.init(), CourseMarkPolicy.init(), Result.init()]);
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

beforeEach(async () => {
  const cols = mongoose.connection.collections;
  await Promise.all(Object.values(cols).map((c) => c.deleteMany({})));
  await GradingPolicy.create({
    key: 'global',
    version: 1,
    rounding: 2,
    repeatPolicy: 'best',
    bands: [
      { min: 0, max: 49, letter: 'F', points: 0, pass: false },
      { min: 50, max: 69, letter: 'C', points: 2, pass: true },
      { min: 70, max: 84, letter: 'B', points: 3, pass: true },
      { min: 85, max: 100, letter: 'A', points: 4, pass: true },
    ],
  });
});

describe('AUDIT 1 — Database Indexes & Constraints', () => {
  it('enforces unique QuizAttempt (quiz, student) and unique Quiz publicHash in MongoDB', async () => {
    const teacher = await makeUser('TEACHER', 'idx.t@example.com');
    const base = await makeBase('IX');
    const { course, offering } = await makeOffering({ teacher, base, code: 'IX101', title: 'Indexes' });
    const student = await makeStudent(base, 'IX/001', 'Index', 'Tester');

    const quizIndexes = await Quiz.collection.indexes();
    const attemptIndexes = await QuizAttempt.collection.indexes();

    expect(quizIndexes.some((i) => i.key.publicHash === 1 && i.unique === true)).toBe(true);
    expect(attemptIndexes.some((i) => i.key.quiz === 1 && i.key.student === 1 && i.unique === true)).toBe(true);

    const quiz = await Quiz.create({
      offering: offering._id,
      course: course._id,
      department: base.department._id,
      program: base.program._id,
      academicYear: base.academicYear._id,
      teacher: teacher._id,
      title: 'Idx Quiz',
      totalMarks: 10,
      passMarks: 5,
      durationMinutes: 30,
      questions: fiveQuestions(2),
    });

    await QuizAttempt.create({
      quiz: quiz._id,
      offering: offering._id,
      student: student._id,
      studentNumber: student.studentId,
      studentName: student.fullName,
      startedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 60_000),
      maxMarks: 10,
      passMarks: 5,
    });

    await expect(
      QuizAttempt.create({
        quiz: quiz._id,
        offering: offering._id,
        student: student._id,
        studentNumber: student.studentId,
        studentName: student.fullName,
        startedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60_000),
        maxMarks: 10,
        passMarks: 5,
      }),
    ).rejects.toMatchObject({ code: 11000 });
  });
});

describe('AUDIT 2 — Examination Resumption, Stale Offline Sync & Concurrency', () => {
  it('handles 45-min exam resumption, 10-min return, stale offline replay protection, and post-deadline auto-submit', async () => {
    const teacher = await makeUser('TEACHER', 'res.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('RS');
    const { course, offering } = await makeOffering({ teacher, base, code: 'RS101', title: 'Resumption' });
    await makePolicy(offering, teacher, 50);
    const student = await makeStudent(base, 'RS/001', 'Resume', 'Student');
    await registerStudent(student, offering, course, base.academicYear);

    const quiz = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
        .send({ title: '45m Exam', durationMinutes: 45, passMarks: 5, questions: fiveQuestions(2) })
    ).body.quiz;
    await request(app).post(`/api/teacher/quizzes/${quiz.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    const verify1 = await request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/verify`).set(CSRF).send({ studentId: 'RS/001', courseCode: 'RS101' });

    // Fire 3 simultaneous START requests -> strictly 1 attempt created, attemptCount === 1
    const starts = await Promise.all([
      request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/start`).set({ Authorization: `Bearer ${verify1.body.verifyToken}`, ...CSRF }).send({}),
      request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/start`).set({ Authorization: `Bearer ${verify1.body.verifyToken}`, ...CSRF }).send({}),
      request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/start`).set({ Authorization: `Bearer ${verify1.body.verifyToken}`, ...CSRF }).send({}),
    ]);
    const ids = new Set(starts.map((s) => s.body.attempt?.attemptId));
    expect(ids.size).toBe(1);
    expect(await QuizAttempt.countDocuments({ quiz: quiz.id, student: student._id })).toBe(1);
    expect((await Quiz.findById(quiz.id).lean()).attemptCount).toBe(1);

    const attemptId = starts[0].body.attempt.attemptId;
    const tok = starts[0].body.attemptToken;

    // Answer all 5 questions (q1 revised to false then back to true with rev 3)
    for (let i = 1; i <= 5; i += 1) {
      await request(app)
        .patch(`/api/public/quizzes/attempts/${attemptId}/answers/q${i}`)
        .set({ Authorization: `Bearer ${tok}`, ...CSRF })
        .send({ booleanAnswer: true, clientRevision: 1 });
    }
    const rev2 = await request(app)
      .patch(`/api/public/quizzes/attempts/${attemptId}/answers/q1`)
      .set({ Authorization: `Bearer ${tok}`, ...CSRF })
      .send({ booleanAnswer: false, clientRevision: 3 });
    expect(rev2.body.revision).toBe(3);

    // Replaying STALE offline queued revision (clientRevision: 2 or equal 3) MUST NOT overwrite newer answer!
    const staleReplay = await request(app)
      .patch(`/api/public/quizzes/attempts/${attemptId}/answers/q1`)
      .set({ Authorization: `Bearer ${tok}`, ...CSRF })
      .send({ booleanAnswer: true, clientRevision: 2 });
    expect(staleReplay.body.staleIgnored).toBe(true);

    const equalReplay = await request(app)
      .patch(`/api/public/quizzes/attempts/${attemptId}/answers/q1`)
      .set({ Authorization: `Bearer ${tok}`, ...CSRF })
      .send({ booleanAnswer: true, clientRevision: 3 });
    expect(equalReplay.body.staleIgnored).toBe(true);

    // Simulate power outage / 10 minutes elapsed on server clock
    const tenMinAgo = new Date(Date.now() - 10 * 60_000);
    const expectedExpires = new Date(tenMinAgo.getTime() + 45 * 60_000);
    await QuizAttempt.updateOne({ _id: attemptId }, { $set: { startedAt: tenMinAgo, expiresAt: expectedExpires } });

    const returnAfter10 = await request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/verify`).set(CSRF).send({ studentId: 'RS/001', courseCode: 'RS101' });
    expect(returnAfter10.body.state).toBe('resume');
    expect(returnAfter10.body.attempt.remainingSeconds).toBeLessThanOrEqual(35 * 60 + 2);
    expect(returnAfter10.body.attempt.remainingSeconds).toBeGreaterThanOrEqual(34 * 60 + 55);
    expect(returnAfter10.body.attempt.answers.length).toBe(5);
    // q1 MUST still be `false` (revision 3), not overwritten by stale replay!
    expect(returnAfter10.body.attempt.answers.find((a) => a.questionId === 'q1').booleanAnswer).toBe(false);

    // Direct GET /attempts/:attemptId (used by browser refresh & extra-time polling) MUST return 200 (not shadowed by /:quizId/:hash!)
    const directGet = await request(app).get(`/api/public/quizzes/attempts/${attemptId}`).set({ Authorization: `Bearer ${tok}` });
    expect(directGet.status).toBe(200);
    expect(directGet.body.state).toBe('in_progress');
    expect(directGet.body.attempt.answers.length).toBe(5);

    // Simulate returning AFTER deadline -> auto-submits previously saved answers (4 right = 8 marks)
    await QuizAttempt.updateOne({ _id: attemptId }, { $set: { expiresAt: new Date(Date.now() - 5_000) } });
    const returnExpired = await request(app).post(`/api/public/quizzes/${quiz.id}/${quiz.publicHash}/verify`).set(CSRF).send({ studentId: 'RS/001', courseCode: 'RS101' });
    expect(returnExpired.body.state).toBe('completed');
    expect(returnExpired.body.result.status).toBe('expired_submitted');
    expect(returnExpired.body.result.earnedMarks).toBe(8);

    // Late answer after expiry MUST be rejected
    const latePatch = await request(app)
      .patch(`/api/public/quizzes/attempts/${attemptId}/answers/q1`)
      .set({ Authorization: `Bearer ${tok}`, ...CSRF })
      .send({ booleanAnswer: true, clientRevision: 99 });
    expect(latePatch.status).toBe(409);
  });
});

describe('AUDIT 3 — Security & Authorization Attack Vectors', () => {
  it('blocks tampering, cross-quiz unlock reuse, verify-token replay, score injection, PDF leak when hidden, and double submit', async () => {
    const teacher1 = await makeUser('TEACHER', 'sec1@example.com');
    const teacher2 = await makeUser('TEACHER', 'sec2@example.com');
    const tokT1 = await makeToken(teacher1);
    const tokT2 = await makeToken(teacher2);
    const base = await makeBase('SC');
    const { course, offering } = await makeOffering({ teacher: teacher1, base, code: 'SC101', title: 'Security' });
    await makePolicy(offering, teacher1, 50);
    const student = await makeStudent(base, 'SC/001', 'Sec', 'Student');
    await registerStudent(student, offering, course, base.academicYear);

    const quizA = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT1}`, ...CSRF })
        .send({ title: 'Quiz A', durationMinutes: 30, passMarks: 5, unlockSecret: 'AAAA', showResultsImmediately: false, showCorrectAnswers: true, questions: fiveQuestions(2) })
    ).body.quiz;
    const quizB = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT1}`, ...CSRF })
        .send({ title: 'Quiz B', durationMinutes: 30, passMarks: 5, unlockSecret: 'BBBB', questions: fiveQuestions(2) })
    ).body.quiz;

    await request(app).post(`/api/teacher/quizzes/${quizA.id}/publish`).set({ Authorization: `Bearer ${tokT1}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${quizB.id}/publish`).set({ Authorization: `Bearer ${tokT1}`, ...CSRF });

    // Wrong hash / swapped quiz ID rejected
    expect((await request(app).get(`/api/public/quizzes/${quizA.id}/${quizB.publicHash}`)).status).toBe(404);
    expect((await request(app).get(`/api/public/quizzes/${quizB.id}/${'0'.repeat(32)}`)).status).toBe(404);

    // Unauthorized teacher cannot read results, attempts, or security events
    expect((await request(app).get(`/api/teacher/quizzes/${quizA.id}/results`).set({ Authorization: `Bearer ${tokT2}` })).status).toBe(404);
    expect((await request(app).get(`/api/teacher/quizzes/${quizA.id}/attempts`).set({ Authorization: `Bearer ${tokT2}` })).status).toBe(404);
    expect((await request(app).get(`/api/teacher/quizzes/${quizA.id}/security-events`).set({ Authorization: `Bearer ${tokT2}` })).status).toBe(404);

    // Start Quiz A
    const vA = await request(app).post(`/api/public/quizzes/${quizA.id}/${quizA.publicHash}/verify`).set(CSRF).send({ studentId: 'SC/001', courseCode: 'SC101' });
    const sA = await request(app).post(`/api/public/quizzes/${quizA.id}/${quizA.publicHash}/start`).set({ Authorization: `Bearer ${vA.body.verifyToken}`, ...CSRF }).send({});
    const attA = sA.body.attempt.attemptId;
    const tokA = sA.body.attemptToken;

    // Replaying verify token against attempt endpoint MUST fail
    const replayVerify = await request(app).get(`/api/public/quizzes/attempts/${attA}`).set({ Authorization: `Bearer ${vA.body.verifyToken}` });
    expect(replayVerify.status).toBe(401);

    // Token with mismatched hash MUST fail
    const staleHashTok = signQuizAttemptToken({
      attemptId: attA,
      quizId: quizA.id,
      hash: quizB.publicHash,
      offeringId: offering._id,
      studentId: student._id,
      studentNumber: student.studentId,
    });
    const badHash = await request(app).get(`/api/public/quizzes/attempts/${attA}`).set({ Authorization: `Bearer ${staleHashTok}` });
    expect(badHash.status).toBe(403);

    // Attempting to inject earnedMarks/passed/status into answer PATCH rejected by strict Zod schema
    const inject = await request(app)
      .patch(`/api/public/quizzes/attempts/${attA}/answers/q1`)
      .set({ Authorization: `Bearer ${tokA}`, ...CSRF })
      .send({ booleanAnswer: true, earnedMarks: 100, passed: true });
    expect(inject.status).toBe(400);

    // Reusing Quiz B's unlock code against Quiz A fails
    await request(app).post(`/api/public/quizzes/attempts/${attA}/events`).set({ Authorization: `Bearer ${tokA}`, ...CSRF }).send({ type: 'fullscreen_exit' });
    const wrongSecret = await request(app).post(`/api/public/quizzes/attempts/${attA}/unlock`).set({ Authorization: `Bearer ${tokA}`, ...CSRF }).send({ secret: 'BBBB' });
    expect(wrongSecret.status).toBe(401);

    // Unlock with Quiz A's secret succeeds
    const rightSecret = await request(app).post(`/api/public/quizzes/attempts/${attA}/unlock`).set({ Authorization: `Bearer ${tokA}`, ...CSRF }).send({ secret: 'AAAA' });
    expect(rightSecret.status).toBe(200);

    // Concurrent double submit is idempotent (completedAttemptCount === 1)
    const [sub1, sub2] = await Promise.all([
      request(app).post(`/api/public/quizzes/attempts/${attA}/submit`).set({ Authorization: `Bearer ${tokA}`, ...CSRF }),
      request(app).post(`/api/public/quizzes/attempts/${attA}/submit`).set({ Authorization: `Bearer ${tokA}`, ...CSRF }),
    ]);
    expect(sub1.status).toBe(200);
    expect(sub2.status).toBe(200);
    expect((await Quiz.findById(quizA.id).lean()).completedAttemptCount).toBe(1);

    // When showResultsImmediately === false, API and PDF MUST NOT leak score/PASS/FAIL!
    expect(sub1.body.result.earnedMarks).toBeUndefined();
    expect(sub1.body.result.passed).toBeUndefined();
    expect(sub1.body.result.review).toBeUndefined();

    const pdfHidden = await request(app)
      .get(`/api/public/quizzes/attempts/${attA}/result.pdf`)
      .set({ Authorization: `Bearer ${tokA}` });
    expect(pdfHidden.status).toBe(200);
    const pdfText = pdfHidden.body.toString('latin1');
    expect(pdfText).not.toContain('MARKS EARNED');
    expect(pdfText).not.toContain('Correct answer:');

    // Verify verify-token cannot be forged as attempt token on Quiz B
    const forgedVerify = signQuizVerifyToken({ quizId: quizA.id, hash: quizA.publicHash, offeringId: offering._id, studentId: student._id, studentNumber: 'SC/001' });
    const crossStart = await request(app).post(`/api/public/quizzes/${quizB.id}/${quizB.publicHash}/start`).set({ Authorization: `Bearer ${forgedVerify}`, ...CSRF }).send({});
    expect(crossStart.status).toBe(403);
  });
});

describe('AUDIT 4 — Course Mark Policy Concurrency & Integrity', () => {
  it('prevents concurrent quiz creation from exceeding policy (50 marks)', async () => {
    const teacher = await makeUser('TEACHER', 'pol.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('PL');
    const { offering } = await makeOffering({ teacher, base, code: 'PL101', title: 'Policy Test' });
    await makePolicy(offering, teacher, 50);

    // Fire 3 concurrent requests each asking for 30 marks against a 50-mark policy
    const results = await Promise.all([
      request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Race 1', durationMinutes: 20, passMarks: 10, questions: fiveQuestions(6) }),
      request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Race 2', durationMinutes: 20, passMarks: 10, questions: fiveQuestions(6) }),
      request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Race 3', durationMinutes: 20, passMarks: 10, questions: fiveQuestions(6) }),
    ]);

    const succeeded = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 400 && r.body.code === 'QUIZ_POLICY_EXCEEDED');
    expect(succeeded).toHaveLength(1);
    expect(rejected).toHaveLength(2);

    const totalInDb = (await Quiz.find({ offering: offering._id }).lean()).reduce((s, q) => s + q.totalMarks, 0);
    expect(totalInDb).toBe(30);
  });

  it('prevents reopening after finalization, ignores incomplete sync, and stays idempotent on double sync', async () => {
    const teacher = await makeUser('TEACHER', 'fin.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('FN');
    const { course, offering } = await makeOffering({ teacher, base, code: 'FN101', title: 'Final Sync' });
    await makePolicy(offering, teacher, 50);
    const student = await makeStudent(base, 'FN/001', 'Fin', 'Student');
    await registerStudent(student, offering, course, base.academicYear);

    // 20 + 20 + 10 = 50
    const q1 = (await request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Q1', durationMinutes: 20, passMarks: 10, questions: [{ id: 'a', type: 'true_false', text: 'T', marks: 20, correctBoolean: true }] })).body.quiz;
    const q2 = (await request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Q2', durationMinutes: 20, passMarks: 10, questions: [{ id: 'b', type: 'true_false', text: 'T', marks: 20, correctBoolean: true }] })).body.quiz;
    const q3 = (await request(app).post(`/api/teacher/courses/${offering._id}/quizzes`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({ title: 'Q3', durationMinutes: 20, passMarks: 5, questions: [{ id: 'c', type: 'true_false', text: 'T', marks: 10, correctBoolean: true }] })).body.quiz;

    // Duplicate must fail because 50/50 already allocated
    const dupFail = await request(app).post(`/api/teacher/quizzes/${q3.id}/duplicate`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    expect(dupFail.status).toBe(400);
    expect(dupFail.body.code).toBe('QUIZ_POLICY_EXCEEDED');

    // Close Q1 only; Q2/Q3 remain open -> sync MUST NOT write final 0s
    await request(app).post(`/api/teacher/quizzes/${q1.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q1.id}/close`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    const earlySync = await request(app).post(`/api/teacher/quizzes/${q1.id}/sync-marks`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    expect(earlySync.body.sync.synced).toBe(0);
    expect(await Result.countDocuments({ offering: offering._id })).toBe(0);

    // Close all & finalize
    await request(app).post(`/api/teacher/quizzes/${q2.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q2.id}/close`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q3.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q3.id}/close`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    await request(app).post(`/api/teacher/courses/${offering._id}/quizzes/finalize-allocation`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    // Sync again -> zero duplicate `Quizzes` entries
    await request(app).post(`/api/teacher/quizzes/${q1.id}/sync-marks`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    const r = await Result.findOne({ offering: offering._id, student: student._id }).lean();
    expect(r.components.filter((c) => c.name === 'Quizzes')).toHaveLength(1);

    // Reopening a quiz after allocation finalized MUST be rejected
    const reopenRes = await request(app).post(`/api/teacher/quizzes/${q1.id}/reopen`).set({ Authorization: `Bearer ${tokT}`, ...CSRF }).send({});
    expect(reopenRes.status).toBe(409);
    expect(reopenRes.body.code).toBe('QUIZ_ALLOCATION_FINALIZED');
  });
});

describe('AUDIT 5 — Department Ranking Repeat Policy & Ties', () => {
  it('applies global repeatPolicy (best), deterministic ties (1, 1, 3), and term filters', async () => {
    const teacher = await makeUser('TEACHER', 'rk.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('RK');
    await TeacherProgramAssignment.create({ teacher: teacher._id, program: base.program._id, status: 'active' });

    const { course: c1, offering: o1 } = await makeOffering({ teacher, base, code: 'RK101', title: 'C1', creditHours: 4, term: 'Semester I' });
    const { offering: o1Repeat } = await makeOffering({ teacher, base, code: 'RK101R', title: 'C1R', creditHours: 4, term: 'Semester II' });

    const s1 = await makeStudent(base, 'RK/001', 'Alpha', 'One');
    const s2 = await makeStudent(base, 'RK/002', 'Beta', 'Two');
    const s3 = await makeStudent(base, 'RK/003', 'Gamma', 'Three');

    // s1 repeats c1: old 50 (gradePoint 2), new 90 (gradePoint 4) -> repeatPolicy 'best' keeps 90!
    await Result.create({ student: s1._id, offering: o1._id, course: c1._id, academicYear: base.academicYear._id, term: 'Semester I', creditHours: 4, totalMark: 50, gradePoint: 2, status: 'published' });
    await Result.create({ student: s1._id, offering: o1Repeat._id, course: c1._id, academicYear: base.academicYear._id, term: 'Semester II', creditHours: 4, totalMark: 90, gradePoint: 4, status: 'published' });
    // s2 ties s1 at 90 / GPA 4
    await Result.create({ student: s2._id, offering: o1._id, course: c1._id, academicYear: base.academicYear._id, term: 'Semester I', creditHours: 4, totalMark: 90, gradePoint: 4, status: 'published' });
    // s3 gets 75 / GPA 3 -> MUST be rank 3 (competition ranking: 1, 1, 3)
    await Result.create({ student: s3._id, offering: o1._id, course: c1._id, academicYear: base.academicYear._id, term: 'Semester I', creditHours: 4, totalMark: 75, gradePoint: 3, status: 'published' });

    const res = await request(app).get('/api/teacher/department-ranking').query({ departmentId: String(base.department._id) }).set({ Authorization: `Bearer ${tokT}` });
    expect(res.status).toBe(200);
    expect(res.body.ranked.map((r) => [r.studentNumber, r.overallAverage, r.rank])).toEqual([
      ['RK/001', 90, 1],
      ['RK/002', 90, 1],
      ['RK/003', 75, 3],
    ]);

    // Filter to Semester I only -> s1 drops to 50 (rank 3)
    const sem1 = await request(app).get('/api/teacher/department-ranking').query({ departmentId: String(base.department._id), term: 'Semester I' }).set({ Authorization: `Bearer ${tokT}` });
    expect(sem1.body.ranked.map((r) => [r.studentNumber, r.overallAverage, r.rank])).toEqual([
      ['RK/002', 90, 1],
      ['RK/003', 75, 2],
      ['RK/001', 50, 3],
    ]);
  });
});
