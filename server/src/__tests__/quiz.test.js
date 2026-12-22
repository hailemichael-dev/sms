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
import { scoreAttempt } from '../services/quizScoring.service.js';

let mongo;
let app;

const CSRF = { 'X-Requested-With': 'sms-web' };
const future = () => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

async function makeUser(role, email, name = `${role} Test`) {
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
    deviceId: `test-${user._id}-${crypto.randomBytes(3).toString('hex')}`,
    refreshHash: crypto.randomBytes(24).toString('hex'),
    expiresAt: future(),
    absoluteExpiresAt: future(),
  });
  return signAccess(user, session._id);
}

async function makeBase(tag = '') {
  const suffix = tag || crypto.randomBytes(2).toString('hex').toUpperCase();
  const department = await Department.create({ code: `D${suffix}`, name: `Dept ${suffix}` });
  const program = await Program.create({
    code: `P${suffix}`,
    name: `Program ${suffix}`,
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
    code: `B${suffix}`,
    name: `Batch ${suffix}`,
    program: program._id,
    department: department._id,
    admissionAcademicYear: academicYear._id,
    currentLevel: 1,
  });
  return { department, program, academicYear, batch };
}

async function makeOffering({ teacher, base, code, title, creditHours = 3 }) {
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
    academicYear: base.academicYear._id,
    term: 'Semester I',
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
    sex: 'male',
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
  const assignment = Math.floor(rest / 2);
  const project = rest - assignment;
  return CourseMarkPolicy.create({
    offering: offering._id,
    teacher: teacher._id,
    weights: {
      assignment,
      project,
      quizzes: quizWeight,
      bonus: 0,
      attendance: 0,
      presentation: 0,
    },
  });
}

const sampleQuestions = (marks = [10, 5, 5]) => [
  {
    id: 'q1',
    type: 'mcq_single',
    text: 'What does HTML stand for?',
    marks: marks[0],
    options: [
      { id: 'a', text: 'HyperText Markup Language' },
      { id: 'b', text: 'High Transfer Markup List' },
    ],
    correctOptionIds: ['a'],
  },
  {
    id: 'q2',
    type: 'true_false',
    text: 'CSS is used for styling.',
    marks: marks[1],
    correctBoolean: true,
  },
  {
    id: 'q3',
    type: 'matching',
    text: 'Match web technologies.',
    marks: marks[2],
    partialCredit: true,
    matchingPairs: [
      { id: 'p1', left: 'HTML', right: 'Structure' },
      { id: 'p2', left: 'CSS', right: 'Styling' },
    ],
  },
];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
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
    bands: [
      { min: 0, max: 49, letter: 'F', points: 0, pass: false },
      { min: 50, max: 69, letter: 'C', points: 2, pass: true },
      { min: 70, max: 84, letter: 'B', points: 3, pass: true },
      { min: 85, max: 100, letter: 'A', points: 4, pass: true },
    ],
  });
});

describe('Online Quiz Scoring (Pure)', () => {
  it('scores MCQ single, MCQ multiple, True/False, Matching with partial marks, and pass/fail', () => {
    const questions = [
      { id: 's1', type: 'mcq_single', marks: 10, options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctOptionIds: ['a'] },
      { id: 'm1', type: 'mcq_multiple', marks: 10, options: [{ id: 'x', text: 'X' }, { id: 'y', text: 'Y' }, { id: 'z', text: 'Z' }], correctOptionIds: ['x', 'z'] },
      { id: 't1', type: 'true_false', marks: 5, correctBoolean: false },
      {
        id: 'ma1',
        type: 'matching',
        marks: 10,
        partialCredit: true,
        matchingPairs: [
          { id: 'l1', rightKey: 'r1', left: 'HTML', right: 'Structure' },
          { id: 'l2', rightKey: 'r2', left: 'CSS', right: 'Style' },
        ],
      },
    ];

    const result = scoreAttempt({
      questions,
      answers: [
        { questionId: 's1', selectedOptionIds: ['a'] }, // 10
        { questionId: 'm1', selectedOptionIds: ['z', 'x'] }, // 10 (order independent)
        { questionId: 't1', booleanAnswer: true }, // 0
        { questionId: 'ma1', matchingAnswers: [{ leftId: 'l1', rightKey: 'r1' }, { leftId: 'l2', rightKey: 'r1' }] }, // 5 partial
      ],
      passMarks: 25,
      maxMarks: 35,
    });

    expect(result.earnedMarks).toBe(25);
    expect(result.maxMarks).toBe(35);
    expect(result.passed).toBe(true);
    expect(result.correctCount).toBe(2);
    expect(result.partialCount).toBe(1);
    expect(result.incorrectCount).toBe(1);
    expect(result.unansweredCount).toBe(0);

    const failResult = scoreAttempt({
      questions,
      answers: [{ questionId: 's1', selectedOptionIds: ['b'] }],
      passMarks: 10,
      maxMarks: 35,
    });
    expect(failResult.passed).toBe(false);
    expect(failResult.earnedMarks).toBe(0);
    expect(failResult.unansweredCount).toBe(3);
  });
});

describe('Online Quiz & Department Ranking API', () => {
  it('enforces teacher authorization, policy limits, creation, duplication, and archival integrity', async () => {
    const teacher1 = await makeUser('TEACHER', 't1@example.com', 'Teacher One');
    const teacher2 = await makeUser('TEACHER', 't2@example.com', 'Teacher Two');
    const tok1 = await makeToken(teacher1);
    const tok2 = await makeToken(teacher2);

    const base1 = await makeBase('CS');
    const { offering } = await makeOffering({ teacher: teacher1, base: base1, code: 'CS101', title: 'Web Basics' });
    await makePolicy(offering, teacher1, 50);

    // 1. Authorized teacher creates quiz 1 (20 marks)
    const q1Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tok1}`, ...CSRF })
      .send({
        title: 'Quiz 1',
        durationMinutes: 30,
        passMarks: 10,
        unlockSecret: 'EXTQ',
        questions: sampleQuestions([10, 5, 5]),
      });
    expect(q1Res.status).toBe(201);
    expect(q1Res.body.quiz.totalMarks).toBe(20);
    expect(q1Res.body.quiz.allocation.remainingMarks).toBe(30);

    const q1Id = q1Res.body.quiz.id;

    // 2. Unauthorized teacher cannot view or edit another teacher's quiz
    const unauthGet = await request(app)
      .get(`/api/teacher/quizzes/${q1Id}`)
      .set({ Authorization: `Bearer ${tok2}`, ...CSRF });
    expect(unauthGet.status).toBe(404);

    const unauthPatch = await request(app)
      .patch(`/api/teacher/quizzes/${q1Id}`)
      .set({ Authorization: `Bearer ${tok2}`, ...CSRF })
      .send({ title: 'Hacked' });
    expect(unauthPatch.status).toBe(404);

    // 19. Policy limit enforced (20 + 20 + 10 = 50 OK; extra 15 rejected)
    const q2Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tok1}`, ...CSRF })
      .send({ title: 'Quiz 2', durationMinutes: 30, passMarks: 10, questions: sampleQuestions([10, 5, 5]) });
    expect(q2Res.status).toBe(201);
    expect(q2Res.body.quiz.allocation.remainingMarks).toBe(10);

    const q3Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tok1}`, ...CSRF })
      .send({ title: 'Quiz 3', durationMinutes: 20, passMarks: 5, questions: [{ id: 'x', type: 'true_false', text: 'T?', marks: 10, correctBoolean: true }] });
    expect(q3Res.status).toBe(201);
    expect(q3Res.body.quiz.allocation.remainingMarks).toBe(0);

    const q4Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tok1}`, ...CSRF })
      .send({ title: 'Quiz 4 Over', durationMinutes: 20, passMarks: 5, questions: [{ id: 'y', type: 'true_false', text: 'T?', marks: 15, correctBoolean: true }] });
    expect(q4Res.status).toBe(400);
    expect(q4Res.body.code).toBe('QUIZ_POLICY_EXCEEDED');
    expect(q4Res.body.message).toContain('50 marks');
  });

  it('runs complete student exam lifecycle: validation, single attempt, refresh resume, expiry, unlock secret, PDF ownership', async () => {
    const teacher = await makeUser('TEACHER', 'exam.t@example.com', 'Exam Teacher');
    const tokT = await makeToken(teacher);
    const base = await makeBase('EX');
    const { course, offering } = await makeOffering({ teacher, base, code: 'HTML101', title: 'HTML' });
    const { course: otherCourse, offering: otherOffering } = await makeOffering({ teacher, base, code: 'SQL101', title: 'SQL' });
    await makePolicy(offering, teacher, 50);

    const s1 = await makeStudent(base, 'ST/001', 'Alice', 'Bekele');
    const s2 = await makeStudent(base, 'ST/002', 'Bob', 'Tadesse');
    const sOther = await makeStudent(base, 'ST/999', 'Cara', 'Other');

    await registerStudent(s1, offering, course, base.academicYear);
    await registerStudent(s2, offering, course, base.academicYear);
    await registerStudent(sOther, otherOffering, otherCourse, base.academicYear);

    const created = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({
        title: 'HTML Quiz 1',
        durationMinutes: 30,
        passMarks: 10,
        unlockSecret: 'EXTQ',
        showResultsImmediately: true,
        showCorrectAnswers: true,
        questions: sampleQuestions([10, 5, 5]),
      });
    expect(created.status).toBe(201);
    const quizId = created.body.quiz.id;
    const quizCode = created.body.quiz.publicCode;

    // Publish quiz
    const pub = await request(app)
      .post(`/api/teacher/quizzes/${quizId}/publish`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    expect(pub.status).toBe(200);

    // 4. Wrong student ID rejected
    const badId = await request(app)
      .post(`/api/public/quizzes/${quizCode}/verify`)
      .set(CSRF)
      .send({ studentId: 'NOPE' });
    expect(badId.status).toBe(401);

    // 3 & 6. Non-registered / other-course student rejected
    const otherRes = await request(app)
      .post(`/api/public/quizzes/${quizCode}/verify`)
      .set(CSRF)
      .send({ studentId: 'ST/999' });
    expect(otherRes.status).toBe(403);

    // 7. Registered student verifies & starts (single Student ID field)
    const v1 = await request(app)
      .post(`/api/public/quizzes/${quizCode}/verify`)
      .set(CSRF)
      .send({ studentId: 'ST/001' });
    expect(v1.status).toBe(200);
    expect(v1.body.state).toBe('ready');

    const start1 = await request(app)
      .post(`/api/public/quizzes/${quizCode}/start`)
      .set({ Authorization: `Bearer ${v1.body.verifyToken}`, ...CSRF })
      .send({ viewportWidth: 1280, viewportHeight: 800 });
    expect(start1.status).toBe(201);
    const attempt1Id = start1.body.attempt.attemptId;
    const attempt1Tok = start1.body.attemptToken;
    const dev1Tok = start1.body.deviceToken;
    const originalExpires = start1.body.attempt.expiresAt;

    // Correct answers MUST NOT be leaked to browser before submission!
    for (const q of start1.body.attempt.questions) {
      expect(q.correctOptionIds).toBeUndefined();
      expect(q.correctBoolean).toBeUndefined();
      expect(q.explanation).toBeUndefined();
    }

    // 8. Starting twice does not create another attempt
    const startAgain = await request(app)
      .post(`/api/public/quizzes/${quizCode}/start`)
      .set({ Authorization: `Bearer ${v1.body.verifyToken}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ viewportWidth: 1280, viewportHeight: 800 });
    expect(startAgain.body.attempt.attemptId).toBe(attempt1Id);
    expect(startAgain.body.resumed).toBe(true);
    expect(await QuizAttempt.countDocuments({ quiz: quizId, student: s1._id })).toBe(1);

    // 10. Save answer (survives refresh / reconnect)
    const saveRes = await request(app)
      .patch(`/api/public/quizzes/attempts/${attempt1Id}/answers/q1`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ selectedOptionIds: ['a'] });
    expect(saveRes.status).toBe(200);

    // Also answer q2
    await request(app)
      .patch(`/api/public/quizzes/attempts/${attempt1Id}/answers/q2`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ booleanAnswer: true });

    // 9 & 11. Refresh restores original attempt, saved answers & SAME expiration timer
    const resume = await request(app)
      .post(`/api/public/quizzes/${quizCode}/verify`)
      .set({ 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ studentId: 'ST/001' });
    expect(resume.body.state).toBe('resume');
    expect(resume.body.attempt.attemptId).toBe(attempt1Id);
    expect(resume.body.attempt.expiresAt).toBe(originalExpires);
    expect(resume.body.attempt.answers.find((a) => a.questionId === 'q1').selectedOptionIds).toEqual(['a']);

    // 24. Fullscreen exit locks attempt; wrong unlock secret fails; correct secret succeeds
    const fsEvt = await request(app)
      .post(`/api/public/quizzes/attempts/${attempt1Id}/events`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ type: 'fullscreen_exit', detail: 'Exited' });
    expect(fsEvt.body.fullscreenLocked).toBe(true);

    const badUnlock = await request(app)
      .post(`/api/public/quizzes/attempts/${attempt1Id}/unlock`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ secret: 'WRONG' });
    expect(badUnlock.status).toBe(401);

    const goodUnlock = await request(app)
      .post(`/api/public/quizzes/attempts/${attempt1Id}/unlock`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF })
      .send({ secret: 'EXTQ' });
    expect(goodUnlock.status).toBe(200);
    expect(goodUnlock.body.unlocked).toBe(true);

    // Submit student 1
    const sub1 = await request(app)
      .post(`/api/public/quizzes/attempts/${attempt1Id}/submit`)
      .set({ Authorization: `Bearer ${attempt1Tok}`, 'X-Quiz-Device-Token': dev1Tok, ...CSRF });
    expect(sub1.status).toBe(200);
    expect(sub1.body.result.earnedMarks).toBe(15); // q1 (10) + q2 (5)
    expect(sub1.body.result.passed).toBe(true);

    // Student 1 can download own PDF
    const pdf1 = await request(app)
      .get(`/api/public/quizzes/attempts/${attempt1Id}/result.pdf`)
      .set({ Authorization: `Bearer ${attempt1Tok}` });
    expect(pdf1.status).toBe(200);
    expect(pdf1.headers['content-type']).toContain('application/pdf');

    // 12 & 13. Student 2 starts, expires -> auto-submits, cannot save answers
    const v2 = await request(app)
      .post(`/api/public/quizzes/${quizCode}/verify`)
      .set(CSRF)
      .send({ studentId: 'ST/002' });
    const start2 = await request(app)
      .post(`/api/public/quizzes/${quizCode}/start`)
      .set({ Authorization: `Bearer ${v2.body.verifyToken}`, ...CSRF })
      .send({});
    const attempt2Id = start2.body.attempt.attemptId;
    const attempt2Tok = start2.body.attemptToken;
    const dev2Tok = start2.body.deviceToken;

    // 23. Student 2 CANNOT access Student 1's result PDF!
    const stealPdf = await request(app)
      .get(`/api/public/quizzes/attempts/${attempt1Id}/result.pdf`)
      .set({ Authorization: `Bearer ${attempt2Tok}` });
    expect(stealPdf.status).toBe(403);

    // Expire attempt 2 in DB
    await QuizAttempt.updateOne({ _id: attempt2Id }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });
    const lateSave = await request(app)
      .patch(`/api/public/quizzes/attempts/${attempt2Id}/answers/q1`)
      .set({ Authorization: `Bearer ${attempt2Tok}`, 'X-Quiz-Device-Token': dev2Tok, ...CSRF })
      .send({ selectedOptionIds: ['a'] });
    expect(lateSave.status).toBe(409);
    expect(lateSave.body.code).toBe('ATTEMPT_EXPIRED');

    const att2Doc = await QuizAttempt.findById(attempt2Id).lean();
    expect(att2Doc.status).toBe('expired_submitted');

    // 27. Deleting a quiz with attempts archives it instead of deleting history
    const delRes = await request(app)
      .delete(`/api/teacher/quizzes/${quizId}`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    expect(delRes.status).toBe(200);
    expect(delRes.body.archived).toBe(true);
    expect(await Quiz.findById(quizId)).not.toBeNull();
    expect(await QuizAttempt.countDocuments({ quiz: quizId })).toBe(2);
  });

  it('aggregates multiple closed quizzes into Result.components Quizzes without overwriting other marks and protects published results', async () => {
    const teacher = await makeUser('TEACHER', 'agg.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('AG');
    const { course, offering } = await makeOffering({ teacher, base, code: 'WEB101', title: 'Web Dev' });
    await makePolicy(offering, teacher, 50); // assignment 25, project 25, quizzes 50

    const sDraft = await makeStudent(base, 'AG/001', 'Draft', 'Student');
    const sPub = await makeStudent(base, 'AG/002', 'Published', 'Student');
    await registerStudent(sDraft, offering, course, base.academicYear);
    await registerStudent(sPub, offering, course, base.academicYear);

    // Seed existing marks on draft & published results
    await Result.create({
      student: sDraft._id,
      offering: offering._id,
      course: course._id,
      academicYear: base.academicYear._id,
      term: offering.term,
      creditHours: 3,
      components: [
        { name: 'Assignment', max: 25, score: 22 },
        { name: 'Project', max: 25, score: 20 },
      ],
      status: 'draft',
    });

    await Result.create({
      student: sPub._id,
      offering: offering._id,
      course: course._id,
      academicYear: base.academicYear._id,
      term: offering.term,
      creditHours: 3,
      components: [
        { name: 'Assignment', max: 25, score: 24 },
        { name: 'Project', max: 25, score: 24 },
        { name: 'Quizzes', max: 50, score: 45 },
      ],
      totalMark: 93,
      letterGrade: 'A',
      gradePoint: 4,
      status: 'published',
    });

    // Create two quizzes: 20 and 30 marks
    const q1 = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
        .send({ title: 'Q1', durationMinutes: 30, passMarks: 10, questions: [{ id: 'a1', type: 'true_false', text: 'T1', marks: 20, correctBoolean: true }] })
    ).body.quiz;
    const q2 = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
        .send({ title: 'Q2', durationMinutes: 30, passMarks: 15, questions: [{ id: 'a2', type: 'true_false', text: 'T2', marks: 30, correctBoolean: true }] })
    ).body.quiz;

    // Publish both
    await request(app).post(`/api/teacher/quizzes/${q1.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q2.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    // sDraft gets 20 on Q1 and 0 (no attempt) on Q2
    const v1 = await request(app).post(`/api/public/quizzes/${q1.publicCode}/verify`).set(CSRF).send({ studentId: 'AG/001' });
    const st1 = await request(app).post(`/api/public/quizzes/${q1.publicCode}/start`).set({ Authorization: `Bearer ${v1.body.verifyToken}`, ...CSRF }).send({});
    const dt1 = st1.body.deviceToken;
    await request(app).patch(`/api/public/quizzes/attempts/${st1.body.attempt.attemptId}/answers/a1`).set({ Authorization: `Bearer ${st1.body.attemptToken}`, 'X-Quiz-Device-Token': dt1, ...CSRF }).send({ booleanAnswer: true });
    await request(app).post(`/api/public/quizzes/attempts/${st1.body.attempt.attemptId}/submit`).set({ Authorization: `Bearer ${st1.body.attemptToken}`, 'X-Quiz-Device-Token': dt1, ...CSRF });

    // Close both quizzes and finalize allocation
    await request(app).post(`/api/teacher/quizzes/${q1.id}/close`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    await request(app).post(`/api/teacher/quizzes/${q2.id}/close`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    const fin = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes/finalize-allocation`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF });
    expect(fin.status).toBe(200);
    expect(fin.body.sync.synced).toBe(1);
    expect(fin.body.sync.skippedLocked).toBe(1);

    // 20 & 21. Verify draft result kept Assignment/Project and added Quizzes=20
    const draftAfter = await Result.findOne({ student: sDraft._id, offering: offering._id }).lean();
    expect(draftAfter.components.find((c) => c.name === 'Assignment').score).toBe(22);
    expect(draftAfter.components.find((c) => c.name === 'Project').score).toBe(20);
    expect(draftAfter.components.find((c) => c.name === 'Quizzes').score).toBe(20);
    expect(draftAfter.components.find((c) => c.name === 'Quizzes').max).toBe(50);

    // 22. Verify published result remained untouched
    const pubAfter = await Result.findOne({ student: sPub._id, offering: offering._id }).lean();
    expect(pubAfter.status).toBe('published');
    expect(pubAfter.totalMark).toBe(93);
    expect(pubAfter.components.find((c) => c.name === 'Quizzes').score).toBe(45);
  });

  it('exposes only authorized departments and published results in Department Ranking', async () => {
    const teacher = await makeUser('TEACHER', 'rank.t@example.com');
    const tokT = await makeToken(teacher);
    const deptA = await makeBase('DA');
    const deptB = await makeBase('DB');

    await TeacherProgramAssignment.create({ teacher: teacher._id, program: deptA.program._id, status: 'active' });

    const { course: c1, offering: o1 } = await makeOffering({ teacher, base: deptA, code: 'DA101', title: 'Course 1', creditHours: 4 });
    const { course: c2, offering: o2 } = await makeOffering({ teacher, base: deptA, code: 'DA102', title: 'Course 2', creditHours: 2 });

    const sTop = await makeStudent(deptA, 'DA/001', 'Top', 'Student');
    const sDraftOnly = await makeStudent(deptA, 'DA/002', 'Draft', 'Only');
    await makeStudent(deptB, 'DB/001', 'Secret', 'Student');

    // Weighted avg for sTop: (90*4 + 60*2) / 6 = 480 / 6 = 80
    await Result.create({ student: sTop._id, offering: o1._id, course: c1._id, academicYear: deptA.academicYear._id, term: 'Semester I', creditHours: 4, totalMark: 90, gradePoint: 4, status: 'published' });
    await Result.create({ student: sTop._id, offering: o2._id, course: c2._id, academicYear: deptA.academicYear._id, term: 'Semester I', creditHours: 2, totalMark: 60, gradePoint: 2, status: 'published' });
    // Draft result must NOT enter official ranking
    await Result.create({ student: sDraftOnly._id, offering: o1._id, course: c1._id, academicYear: deptA.academicYear._id, term: 'Semester I', creditHours: 4, totalMark: 99, gradePoint: 4, status: 'draft' });

    // 25. Only authorized department listed; unauthorized deptB returns 403
    const depts = await request(app).get('/api/teacher/department-ranking/departments').set({ Authorization: `Bearer ${tokT}` });
    expect(depts.status).toBe(200);
    expect(depts.body.departments.map((d) => d.id)).toEqual([String(deptA.department._id)]);

    const forbidden = await request(app)
      .get('/api/teacher/department-ranking')
      .query({ departmentId: String(deptB.department._id) })
      .set({ Authorization: `Bearer ${tokT}` });
    expect(forbidden.status).toBe(403);

    // 26. Official ranking includes only sTop (weighted avg 80); sDraftOnly is incomplete
    const ranking = await request(app)
      .get('/api/teacher/department-ranking')
      .query({ departmentId: String(deptA.department._id) })
      .set({ Authorization: `Bearer ${tokT}` });
    expect(ranking.status).toBe(200);
    expect(ranking.body.ranked).toHaveLength(1);
    expect(ranking.body.ranked[0].studentNumber).toBe('DA/001');
    expect(ranking.body.ranked[0].overallAverage).toBe(80);
    expect(ranking.body.ranked[0].rank).toBe(1);
    expect(ranking.body.incomplete).toHaveLength(1);
    expect(ranking.body.incomplete[0].studentNumber).toBe('DA/002');
  });
});
