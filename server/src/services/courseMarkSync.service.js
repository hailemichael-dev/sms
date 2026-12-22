import { CourseMarkPolicy, MARK_COMPONENTS } from '../models/CourseMarkPolicy.js';
import { CourseOffering, CourseRegistration } from '../models/Offering.js';
import { Assessment } from '../models/Assessment.js';
import { AssessmentSubmission } from '../models/AssessmentSubmission.js';
import { Quiz, quizEffectiveStatus } from '../models/Quiz.js';
import { QuizAttempt } from '../models/QuizAttempt.js';
import { Result } from '../models/Records.js';
import { ownFilter } from './registrar.helpers.js';
import { audit } from './audit.service.js';

const ROUND2 = (v) => Math.round((Number(v) + Number.EPSILON) * 100) / 100;
const LOCKED_RESULT_STATUSES = ['submitted', 'under_review', 'approved', 'published'];
const titleKey = (t) => String(t || '').trim().toLowerCase().replace(/\s+/g, ' ');

const ASSESSMENT_TO_POLICY_KEY = {
  assignment: 'assignment',
  project: 'project',
  presentation: 'presentation',
  practical: 'assignment',
  other: 'assignment',
};

const POLICY_LABELS = Object.fromEntries(MARK_COMPONENTS.map(({ key, label }) => [key, label]));

// Computes automatic component metadata AND synchronizes finalized/graded scores
// into Result.components without overwriting manual or locked/published records.
export async function syncCourseMarksForOffering(offeringId, { actorId = null, write = true } = {}) {
  const [policy, offering] = await Promise.all([
    CourseMarkPolicy.findOne({ offering: offeringId }).lean(),
    CourseOffering.findById(offeringId).lean(),
  ]);
  if (!policy || !offering) {
    return {
      synced: 0,
      skippedLocked: 0,
      componentMeta: {},
      studentComponentStatus: {},
      syncedAt: null,
    };
  }

  const now = new Date();
  const [registrations, quizzes, assessments, existingResults] = await Promise.all([
    CourseRegistration.find({ offering: offeringId, status: 'registered' }).select('student').lean(),
    Quiz.find(
      ownFilter({
        offering: offeringId,
        $or: [{ status: { $ne: 'archived' } }, { attemptCount: { $gt: 0 } }],
      }),
    ).lean(),
    Assessment.find(
      ownFilter({
        offering: offeringId,
        type: { $in: ['assignment', 'project', 'presentation', 'practical', 'other'] },
      }),
    ).lean(),
    Result.find({ offering: offeringId }).lean(),
  ]);

  const quizIds = quizzes.map((q) => q._id);
  const assessmentIds = assessments.map((a) => a._id);

  const [completedAttempts, gradedSubmissions] = await Promise.all([
    quizIds.length
      ? QuizAttempt.find(
          ownFilter({
            quiz: { $in: quizIds },
            status: { $in: ['submitted', 'expired_submitted'] },
          }),
        )
          .select('quiz student earnedMarks')
          .lean()
      : [],
    assessmentIds.length
      ? AssessmentSubmission.find(
          ownFilter({
            assessment: { $in: assessmentIds },
            status: 'graded',
            score: { $ne: null },
          }),
        )
          .select('assessment student score')
          .lean()
      : [],
  ]);

  // Index completed quiz scores uniquely: studentId -> quizId -> earnedMarks
  const quizScoreByStudent = new Map();
  for (const att of completedAttempts) {
    const sid = String(att.student);
    const qid = String(att.quiz);
    if (!quizScoreByStudent.has(sid)) quizScoreByStudent.set(sid, new Map());
    quizScoreByStudent.get(sid).set(qid, Number(att.earnedMarks || 0));
  }

  // Index graded assessment submissions uniquely: studentId -> assessmentId -> score
  const subScoreByStudent = new Map();
  for (const sub of gradedSubmissions) {
    const sid = String(sub.student);
    const aid = String(sub.assessment);
    if (!subScoreByStudent.has(sid)) subScoreByStudent.set(sid, new Map());
    subScoreByStudent.get(sid).set(aid, Number(sub.score));
  }

  // Group assessments by policy component key
  const assessmentsByKey = new Map();
  for (const a of assessments) {
    const key = ASSESSMENT_TO_POLICY_KEY[a.type] || 'assignment';
    if (!assessmentsByKey.has(key)) assessmentsByKey.set(key, []);
    assessmentsByKey.get(key).push(a);
  }

  const allQuizzesClosed =
    quizzes.length > 0 &&
    quizzes.every((q) => {
      const eff = quizEffectiveStatus(q, now);
      return eff === 'completed' || (eff === 'archived' && (q.attemptCount || 0) > 0);
    });
  const quizAllocated = ROUND2(quizzes.reduce((sum, q) => sum + Number(q.totalMarks || 0), 0));
  const quizMax = ROUND2(Number(policy.weights?.quizzes || 0));
  const quizCanFinalize = Boolean(policy.quizzesFinalized && allQuizzesClosed);

  // Build component metadata so TeacherCourseMarkDetail knows which fields are Automatic & Read-Only
  const componentMeta = {};
  for (const { key, label } of MARK_COMPONENTS) {
    const max = ROUND2(Number(policy.weights?.[key] || 0));
    if (key === 'quizzes' && quizzes.length > 0) {
      componentMeta[key] = {
        key,
        label,
        max,
        source: 'automatic',
        managedBy: 'online_quizzes',
        sourceLabel: 'Online Quizzes',
        readOnly: true,
        status: quizCanFinalize ? 'synced' : 'pending',
        itemCount: quizzes.length,
        allocatedMarks: quizAllocated,
        finalized: Boolean(policy.quizzesFinalized),
        allClosed: allQuizzesClosed,
        detail: quizCanFinalize
          ? `${quizzes.length} closed quiz${quizzes.length === 1 ? '' : 'zes'} synced`
          : !allQuizzesClosed
            ? `${quizzes.filter((q) => quizEffectiveStatus(q, now) !== 'completed').length} quiz still open`
            : 'Pending allocation finalization',
      };
    } else if (assessmentsByKey.has(key)) {
      const items = assessmentsByKey.get(key);
      componentMeta[key] = {
        key,
        label,
        max,
        source: 'automatic',
        managedBy: 'assessments',
        sourceLabel: `${label} Portal`,
        readOnly: true,
        status: 'synced',
        itemCount: items.length,
        detail: `${items.length} ${label.toLowerCase()} item${items.length === 1 ? '' : 's'} linked`,
      };
    } else {
      componentMeta[key] = {
        key,
        label,
        max,
        source: 'manual',
        managedBy: 'manual',
        sourceLabel: key === 'attendance' ? 'Existing Workflow' : 'Manual',
        readOnly: false,
        status: 'manual',
        itemCount: 0,
        detail: key === 'attendance' ? 'Existing attendance workflow' : 'Manual entry',
      };
    }
  }

  const resultByStudent = new Map(existingResults.map((r) => [String(r.student), r]));
  const studentComponentStatus = {};
  let synced = 0;
  let skippedLocked = 0;

  for (const reg of registrations) {
    const sid = String(reg.student);
    const existing = resultByStudent.get(sid);
    const locked = Boolean(existing && LOCKED_RESULT_STATUSES.includes(existing.status));
    if (locked) skippedLocked += 1;

    const perStudent = {};
    const updates = {};

    // 1. Quizzes automatic score
    if (quizzes.length > 0) {
      const perQuiz = quizScoreByStudent.get(sid) || new Map();
      let earned = 0;
      let attemptedClosedCount = 0;
      for (const q of quizzes) {
        if (perQuiz.has(String(q._id))) {
          earned += Number(perQuiz.get(String(q._id)));
          attemptedClosedCount += 1;
        }
      }
      const capped = ROUND2(Math.min(Math.max(0, earned), quizMax));
      if (quizCanFinalize) {
        // Finalized & all closed: student without attempt gets 0 for missed closed quiz.
        perStudent.quizzes = { score: capped, status: 'synced', source: 'automatic', label: `${capped}/${quizMax}` };
        updates.Quizzes = { max: quizMax, score: capped };
      } else {
        // Not finalized or quizzes still open: NEVER treat unclosed quizzes as final zero!
        perStudent.quizzes = {
          score: attemptedClosedCount > 0 ? capped : null,
          status: 'pending',
          source: 'automatic',
          label: attemptedClosedCount > 0 ? `${capped} (Pending)` : 'Pending',
        };
      }
    }

    // 2. Assessment components automatic score (Assignment, Project, Presentation)
    const existingComps = existing?.components || [];
    for (const [key, items] of assessmentsByKey.entries()) {
      const label = POLICY_LABELS[key];
      const max = ROUND2(Number(policy.weights?.[key] || 0));
      const perSub = subScoreByStudent.get(sid) || new Map();

      let sum = 0;
      let gradedCount = 0;
      for (const a of items) {
        if (perSub.has(String(a._id))) {
          sum += Number(perSub.get(String(a._id)));
          gradedCount += 1;
        } else {
          // Fallback to gradebook component entry saved under assessment title
          const matchComp = existingComps.find((c) => titleKey(c.name) === titleKey(a.title));
          if (matchComp && matchComp.score !== null && matchComp.score !== undefined) {
            sum += Number(matchComp.score);
            gradedCount += 1;
          }
        }
      }

      if (gradedCount === 0) {
        // Do NOT treat ungraded assessments as zero!
        perStudent[key] = { score: null, status: 'pending', source: 'automatic', label: 'Pending' };
      } else {
        const capped = ROUND2(Math.min(Math.max(0, sum), max));
        const allGraded = gradedCount === items.length;
        perStudent[key] = {
          score: capped,
          status: allGraded ? 'synced' : 'pending',
          source: 'automatic',
          label: allGraded ? `${capped}/${max}` : `${capped} (Partial)`,
        };
        updates[label] = { max, score: capped };
      }
    }

    studentComponentStatus[sid] = perStudent;

    // Write only changed automatic components on unlocked results
    if (write && !locked && Object.keys(updates).length > 0) {
      let changed = false;
      const nextComponents = existingComps.map((c) => ({ name: c.name, max: c.max, score: c.score }));
      for (const [compName, { max, score }] of Object.entries(updates)) {
        const idx = nextComponents.findIndex((c) => titleKey(c.name) === titleKey(compName));
        if (idx === -1) {
          nextComponents.push({ name: compName, max, score });
          changed = true;
        } else if (nextComponents[idx].score !== score || nextComponents[idx].max !== max) {
          nextComponents[idx] = { name: compName, max, score };
          changed = true;
        }
      }

      if (changed) {
        await Result.updateOne(
          { student: reg.student, offering: offeringId },
          {
            $set: {
              components: nextComponents,
              totalMark: null,
              letterGrade: null,
              gradePoint: null,
              passed: false,
              gradingPolicyVersion: null,
              status: 'draft',
              enteredBy: actorId || existing?.enteredBy || null,
            },
            $setOnInsert: {
              student: reg.student,
              offering: offeringId,
              course: offering.course,
              academicYear: offering.academicYear,
              term: offering.term,
              creditHours: offering.creditHours,
            },
          },
          { upsert: true },
        );
        synced += 1;
      }
    }
  }

  let syncedAt = policy.quizzesSyncedAt || null;
  if (write && synced > 0) {
    syncedAt = now;
    await CourseMarkPolicy.updateOne({ _id: policy._id }, { $set: { quizzesSyncedAt: now } });
    audit({
      actorId,
      action: 'course_marks.auto_synced',
      targetType: 'CourseOffering',
      targetId: offeringId,
      meta: { synced, skippedLocked },
    });
  }

  return { synced, skippedLocked, componentMeta, studentComponentStatus, syncedAt };
}
