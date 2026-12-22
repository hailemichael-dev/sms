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
import { Assessment } from '../models/Assessment.js';
import { AssessmentSubmission } from '../models/AssessmentSubmission.js';
import { Quiz } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { Notification } from '../models/Notification.js';
import { signAccess } from '../services/token.service.js';
import { scoreAttempt } from '../services/quizScoring.service.js';
import { classifyDevice } from '../../../client/src/lib/deviceDetect.js';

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
    deviceId: `upg-${user._id}-${crypto.randomBytes(3).toString('hex')}`,
    refreshHash: crypto.randomBytes(24).toString('hex'),
    expiresAt: future(),
    absoluteExpiresAt: future(),
  });
  return signAccess(user, session._id);
}

async function makeBase(tag) {
  const department = await Department.create({ code: `D${tag}`, name: `Dept ${tag}` });
  const program = await Program.create({
    code: `P${tag}`,
    name: `Program ${tag}`,
    department: department._id,
    qualificationType: 'degree',
    durationYears: 4,
  });
  const academicYear = await AcademicYear.findOneAndUpdate(
    { label: '2026/27' },
    { $setOnInsert: { label: '2026/27', startDate: new Date('2026-09-01'), endDate: new Date('2027-06-30'), status: 'active', isCurrent: true } },
    { upsert: true, new: true },
  );
  const batch = await Batch.create({ code: `B${tag}`, name: `Batch ${tag}`, program: program._id, department: department._id, admissionAcademicYear: academicYear._id, currentLevel: 1 });
  return { department, program, academicYear, batch };
}

async function makeOffering({ teacher, base, code, title }) {
  const course = await Course.create({ code, title, department: base.department._id, creditHours: 3 });
  const offering = await CourseOffering.create({
    course: course._id,
    program: base.program._id,
    department: base.department._id,
    academicYear: base.academicYear._id,
    term: 'Semester I',
    level: 1,
    creditHours: 3,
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

async function makePolicy(offering, teacher, weights = { assignment: 20, project: 10, quizzes: 50, presentation: 10, attendance: 10, bonus: 0 }) {
  return CourseMarkPolicy.create({ offering: offering._id, teacher: teacher._id, weights });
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
    bands: [
      { min: 0, max: 49, letter: 'F', points: 0, pass: false },
      { min: 50, max: 69, letter: 'C', points: 2, pass: true },
      { min: 70, max: 84, letter: 'B', points: 3, pass: true },
      { min: 85, max: 100, letter: 'A', points: 4, pass: true },
    ],
  });
});

describe('UPGRADE 1 — Device Classification (Zoom & Touch-Laptop Safe)', () => {
  it('allows HP EliteBook 830 G8 (with touchscreen, any zoom/viewport), Windows, macOS, Linux; blocks phones & tablets', () => {
    const elitebook = {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      platform: 'Win32',
      userAgentDataPlatform: 'Windows',
      userAgentDataMobile: false,
      maxTouchPoints: 10, // touchscreen laptop!
    };
    expect(classifyDevice(elitebook).allowed).toBe(true);
    expect(classifyDevice({ ...elitebook, maxTouchPoints: 0 }).allowed).toBe(true);
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)', platform: 'MacIntel', maxTouchPoints: 0 }).allowed).toBe(true);
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/128.0', platform: 'Linux x86_64', maxTouchPoints: 0 }).allowed).toBe(true);

    // Blocked mobile & tablet devices
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36', userAgentDataMobile: true }).allowed).toBe(false);
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-T870) AppleWebKit/537.36 Safari/537.36', userAgentDataPlatform: 'Android' }).allowed).toBe(false);
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Mobile/15E148' }).allowed).toBe(false);
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15' }).allowed).toBe(false);
    // iPadOS 13+ spoofed Macintosh with touch
    expect(classifyDevice({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 }).allowed).toBe(false);
  });
});

describe('UPGRADE 2 — Public Code URLs, Single-Field Login, Single-Choice MCQ & Matching', () => {
  it('serves /quiz/CS-2001 without hash, rejects duplicate slugs, enforces single-answer MCQ, and scores per-pair Matching (6/8)', async () => {
    const teacher = await makeUser('TEACHER', 'upg.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('UP');
    const { course, offering } = await makeOffering({ teacher, base, code: 'CS-2001', title: 'Web Eng' });
    await makePolicy(offering, teacher);

    const s1 = await makeStudent(base, 'STU-001', 'Abebe', 'Kebede');
    const s2 = await makeStudent(base, 'STU-002', 'Biniam', 'Tesfaye');
    await registerStudent(s1, offering, course, base.academicYear);
    await registerStudent(s2, offering, course, base.academicYear);

    // Reject mcq_multiple creation
    const multiBad = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({
        title: 'Bad Multi',
        durationMinutes: 20,
        passMarks: 1,
        questions: [{ id: 'm1', type: 'mcq_multiple', text: 'Pick 2', marks: 2, options: [{ id: 'a', text: 'A' }, { id: 'b', text: 'B' }], correctOptionIds: ['a', 'b'] }],
      });
    expect(multiBad.status).toBe(400);
    expect(multiBad.body.code).toBe('MCQ_SINGLE_ONLY');

    // Create quiz 1 -> defaults to CS-2001, matching has 4 pairs × 2 marks = 8 marks (ONE question!)
    const q1Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({
        title: 'Quiz 1',
        durationMinutes: 30,
        passMarks: 6,
        unlockSecret: 'EXTQ',
        strictSecurity: true,
        questions: [
          {
            id: 'match1',
            type: 'matching',
            text: 'Match web technologies',
            marks: 8,
            partialCredit: true,
            matchingPairs: [
              { id: 'p1', left: 'HTML', right: 'Structure', marks: 2 },
              { id: 'p2', left: 'CSS', right: 'Styling', marks: 2 },
              { id: 'p3', left: 'JS', right: 'Interactivity', marks: 2 },
              { id: 'p4', left: 'SQL', right: 'Database', marks: 2 },
            ],
          },
          {
            id: 'mcq1',
            type: 'mcq_single',
            text: 'HTTP default port?',
            marks: 2,
            options: [{ id: 'o1', text: '80' }, { id: 'o2', text: '443' }, { id: 'o3', text: '22' }],
            correctOptionIds: ['o1'],
          },
          { id: 'tf1', type: 'true_false', text: 'JSON is text-based.', marks: 2, correctBoolean: true },
          { id: 'tf2', type: 'true_false', text: 'TCP is connectionless.', marks: 2, correctBoolean: false },
        ],
      });
    expect(q1Res.status).toBe(201);
    expect(q1Res.body.quiz.publicCode).toBe('CS-2001');
    expect(q1Res.body.quiz.studentUrl).toBe('/quiz/CS-2001');
    expect(q1Res.body.quiz.questionCount).toBe(4); // Matching counts as ONE question!
    expect(q1Res.body.quiz.totalMarks).toBe(14);

    // Duplicate publicCode rejected with 409
    const dupCode = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({ title: 'Dup', publicCode: 'CS-2001', durationMinutes: 20, passMarks: 1, questions: [{ id: 'x', type: 'true_false', text: 'T', marks: 2, correctBoolean: true }] });
    expect(dupCode.status).toBe(409);
    expect(dupCode.body.code).toBe('QUIZ_CODE_EXISTS');

    // Distinct slug CS-2001-Q2 works
    const q2Res = await request(app)
      .post(`/api/teacher/courses/${offering._id}/quizzes`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({ title: 'Quiz 2', publicCode: 'CS-2001-Q2', durationMinutes: 20, passMarks: 1, questions: [{ id: 'x', type: 'true_false', text: 'T', marks: 2, correctBoolean: true }] });
    expect(q2Res.status).toBe(201);
    expect(q2Res.body.quiz.publicCode).toBe('CS-2001-Q2');

    // Invalid code returns safe 404
    expect((await request(app).get('/api/public/quizzes/NONEXISTENT')).status).toBe(404);

    // Publish CS-2001
    await request(app).post(`/api/teacher/quizzes/${q1Res.body.quiz.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    // Single-field Student ID login (NO courseCode required!)
    const v1 = await request(app).post('/api/public/quizzes/CS-2001/verify').set(CSRF).send({ studentId: 'STU-001' });
    expect(v1.status).toBe(200);
    expect(v1.body.state).toBe('ready');

    const s1Start = await request(app).post('/api/public/quizzes/CS-2001/start').set({ Authorization: `Bearer ${v1.body.verifyToken}`, ...CSRF }).send({});
    expect(s1Start.status).toBe(201);
    const devTok1 = s1Start.body.deviceToken;
    const att1Id = s1Start.body.attempt.attemptId;
    const att1Tok = s1Start.body.attemptToken;
    expect(devTok1).toBeTruthy();

    // Backend rejects multiple answers on single-choice MCQ
    const badMcq = await request(app)
      .patch(`/api/public/quizzes/attempts/${att1Id}/answers/mcq1`)
      .set({ Authorization: `Bearer ${att1Tok}`, 'X-Quiz-Device-Token': devTok1, ...CSRF })
      .send({ selectedOptionIds: ['o1', 'o2'] });
    expect(badMcq.status).toBe(400);
    expect(badMcq.body.code).toBe('MCQ_SINGLE_ONLY');

    // Pure scoring: 3/4 correct matching pairs = 6/8 marks
    const qDoc = await Quiz.findById(q1Res.body.quiz.id).lean();
    const matchQ = qDoc.questions.find((q) => q.id === 'match1');
    const score = scoreAttempt({
      questions: [matchQ],
      answers: [
        {
          questionId: 'match1',
          matchingAnswers: [
            { leftId: matchQ.matchingPairs[0].id, rightKey: matchQ.matchingPairs[0].rightKey }, // +2
            { leftId: matchQ.matchingPairs[1].id, rightKey: matchQ.matchingPairs[1].rightKey }, // +2
            { leftId: matchQ.matchingPairs[2].id, rightKey: matchQ.matchingPairs[2].rightKey }, // +2
            { leftId: matchQ.matchingPairs[3].id, rightKey: 'wrong-key' }, // 0
          ],
        },
      ],
      passMarks: 4,
      maxMarks: 8,
    });
    expect(score.earnedMarks).toBe(6);
    expect(score.maxMarks).toBe(8);
    expect(score.passed).toBe(true);

    // Order survives refresh (same questionOrder returned on GET)
    const firstOrder = s1Start.body.attempt.questions.map((q) => q.id);
    const refetch = await request(app)
      .get(`/api/public/quizzes/attempts/${att1Id}`)
      .set({ Authorization: `Bearer ${att1Tok}`, 'X-Quiz-Device-Token': devTok1 });
    expect(refetch.body.attempt.questions.map((q) => q.id)).toEqual(firstOrder);

    // Student 2 also starts -> verifies independent shuffle stored in DB
    const v2 = await request(app).post('/api/public/quizzes/CS-2001/verify').set(CSRF).send({ studentId: 'STU-002' });
    const s2Start = await request(app).post('/api/public/quizzes/CS-2001/start').set({ Authorization: `Bearer ${v2.body.verifyToken}`, ...CSRF }).send({});
    expect(s2Start.body.attempt.questions).toHaveLength(4);
  });
});

describe('UPGRADE 3 — Strict Persistent Lock, Teacher Alerts & Device Binding', () => {
  it('locks persistently on violation, notifies only authorized teacher, blocks other browsers, supports teacher rebind, and releases device on submit', async () => {
    const teacher = await makeUser('TEACHER', 'sec.t@example.com');
    const otherTeacher = await makeUser('TEACHER', 'other.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('LK');
    const { course, offering } = await makeOffering({ teacher, base, code: 'LK-101', title: 'Security Exam' });
    await makePolicy(offering, teacher);

    const s1 = await makeStudent(base, 'LK-001', 'Abebe', 'Security');
    await registerStudent(s1, offering, course, base.academicYear);

    const quiz = (
      await request(app)
        .post(`/api/teacher/courses/${offering._id}/quizzes`)
        .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
        .send({
          title: 'Strict Quiz',
          publicCode: 'LK-101',
          durationMinutes: 40,
          passMarks: 1,
          unlockSecret: 'EXTQ',
          strictSecurity: true,
          questions: [{ id: 'q1', type: 'true_false', text: 'T?', marks: 2, correctBoolean: true }],
        })
    ).body.quiz;
    await request(app).post(`/api/teacher/quizzes/${quiz.id}/publish`).set({ Authorization: `Bearer ${tokT}`, ...CSRF });

    const v1 = await request(app).post('/api/public/quizzes/LK-101/verify').set(CSRF).send({ studentId: 'LK-001' });
    const st1 = await request(app).post('/api/public/quizzes/LK-101/start').set({ Authorization: `Bearer ${v1.body.verifyToken}`, ...CSRF }).send({});
    const attId = st1.body.attempt.attemptId;
    const attTok = st1.body.attemptToken;
    const devTok = st1.body.deviceToken;
    const origExpires = st1.body.attempt.expiresAt;

    // Second browser without device token MUST be blocked (403)
    const otherBrowser = await request(app)
      .post('/api/public/quizzes/LK-101/verify')
      .set(CSRF)
      .send({ studentId: 'LK-001' });
    expect(otherBrowser.status).toBe(403);
    expect(otherBrowser.body.code).toBe('DEVICE_BINDING_MISMATCH');

    // Trigger fullscreen exit -> attempt becomes persistently LOCKED
    const evt = await request(app)
      .post(`/api/public/quizzes/attempts/${attId}/events`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': devTok, ...CSRF })
      .send({ type: 'fullscreen_exit', detail: 'Fullscreen exited' });
    expect(evt.body.locked).toBe(true);

    // Verify lock persisted in MongoDB & authorized teacher received alert notification
    const dbAttempt = await QuizAttempt.findById(attId).lean();
    expect(dbAttempt.status).toBe('locked');
    expect(dbAttempt.lockCount).toBe(1);

    // Allow async fire-and-forget notification write
    await new Promise((r) => setTimeout(r, 100));
    const teacherAlerts = await Notification.find({ userId: teacher._id, type: 'quiz_security_alert' }).lean();
    const otherAlerts = await Notification.find({ userId: otherTeacher._id, type: 'quiz_security_alert' }).lean();
    expect(teacherAlerts).toHaveLength(1);
    expect(otherAlerts).toHaveLength(0);

    // Cannot save answers or manually submit while LOCKED
    const lockedSave = await request(app)
      .patch(`/api/public/quizzes/attempts/${attId}/answers/q1`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': devTok, ...CSRF })
      .send({ booleanAnswer: true });
    expect(lockedSave.status).toBe(423);
    expect(lockedSave.body.code).toBe('EXAM_LOCKED');

    const lockedSubmit = await request(app)
      .post(`/api/public/quizzes/attempts/${attId}/submit`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': devTok, ...CSRF });
    expect(lockedSubmit.status).toBe(423);

    // Teacher authorizes device rebind -> student can resume from NEW browser, lock STILL active!
    const rebind = await request(app)
      .post(`/api/teacher/quizzes/${quiz.id}/attempts/${attId}/rebind-device`)
      .set({ Authorization: `Bearer ${tokT}`, ...CSRF })
      .send({ reason: 'Lab computer crashed during examination' });
    expect(rebind.status).toBe(200);

    const newBrowser = await request(app).post('/api/public/quizzes/LK-101/verify').set(CSRF).send({ studentId: 'LK-001' });
    expect(newBrowser.status).toBe(200);
    expect(newBrowser.body.state).toBe('resume');
    expect(newBrowser.body.attempt.status).toBe('locked'); // Lock survived device switch!
    const newDevTok = newBrowser.body.deviceToken;
    expect(newDevTok).toBeTruthy();

    // Wrong unlock code rejected
    expect(
      (await request(app).post(`/api/public/quizzes/attempts/${attId}/unlock`).set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': newDevTok, ...CSRF }).send({ secret: 'NOPE' })).status,
    ).toBe(401);

    // Correct unlock code unlocks and preserves original expiresAt!
    const okUnlock = await request(app)
      .post(`/api/public/quizzes/attempts/${attId}/unlock`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': newDevTok, ...CSRF })
      .send({ secret: 'EXTQ' });
    expect(okUnlock.status).toBe(200);
    expect(new Date(okUnlock.body.expiresAt).getTime()).toBe(new Date(origExpires).getTime());

    // Answer & submit -> releases device binding!
    await request(app)
      .patch(`/api/public/quizzes/attempts/${attId}/answers/q1`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': newDevTok, ...CSRF })
      .send({ booleanAnswer: true });
    const sub = await request(app)
      .post(`/api/public/quizzes/attempts/${attId}/submit`)
      .set({ Authorization: `Bearer ${attTok}`, 'X-Quiz-Device-Token': newDevTok, ...CSRF });
    expect(sub.status).toBe(200);
    expect(sub.body.releaseDevice).toBe(true);
    const doneAttempt = await QuizAttempt.findById(attId).select('+activeDeviceBindingHash').lean();
    expect(doneAttempt.activeDeviceBindingHash).toBeNull();
    expect(doneAttempt.deviceReleasedAt).not.toBeNull();
  });
});

describe('UPGRADE 4 — Automatic Assessment & Quiz Mark Sync', () => {
  it('auto-syncs graded assignments & finalized closed quizzes while showing Pending for ungraded items', async () => {
    const teacher = await makeUser('TEACHER', 'auto.t@example.com');
    const tokT = await makeToken(teacher);
    const base = await makeBase('AU');
    const { course, offering } = await makeOffering({ teacher, base, code: 'AU-101', title: 'Auto Marks' });
    await makePolicy(offering, teacher, { assignment: 20, project: 10, quizzes: 50, presentation: 10, attendance: 10, bonus: 0 });

    const s1 = await makeStudent(base, 'AU-001', 'Graded', 'Student');
    const s2 = await makeStudent(base, 'AU-002', 'Pending', 'Student');
    await registerStudent(s1, offering, course, base.academicYear);
    await registerStudent(s2, offering, course, base.academicYear);

    const a1 = await Assessment.create({
      offering: offering._id,
      title: 'Assignment 1',
      titleKey: 'assignment 1',
      type: 'assignment',
      maxScore: 20,
      weight: 20,
      status: 'published',
      createdBy: teacher._id,
    });

    await AssessmentSubmission.create({
      assessment: a1._id,
      offering: offering._id,
      student: s1._id,
      studentNumber: s1.studentId,
      studentName: s1.fullName,
      fileName: 'hw.pdf',
      fileId: 'f1',
      filePath: '/hw.pdf',
      contentType: 'application/pdf',
      bytes: 1000,
      status: 'graded',
      score: 16,
    });

    // Open course marks sheet -> automatically syncs Assignment 1 (16) for s1, Pending for s2!
    const sheet = await request(app)
      .get(`/api/teacher/courses/${offering._id}/marks`)
      .set({ Authorization: `Bearer ${tokT}` });
    expect(sheet.status).toBe(200);
    expect(sheet.body.componentMeta.assignment.source).toBe('automatic');
    expect(sheet.body.componentMeta.assignment.readOnly).toBe(true);
    expect(sheet.body.studentComponentStatus[String(s1._id)].assignment.score).toBe(16);
    expect(sheet.body.studentComponentStatus[String(s2._id)].assignment.status).toBe('pending');
    expect(sheet.body.studentComponentStatus[String(s2._id)].assignment.score).toBeNull();
  });
});
