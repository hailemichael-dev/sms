import { asyncHandler } from '../utils/asyncHandler.js';
import { audit } from '../services/audit.service.js';
import {
  addExtraTimeToAttempt,
  archiveQuiz,
  authorizeDeviceRebind,
  closeQuiz,
  createQuiz,
  deleteQuiz,
  duplicateQuiz,
  exportQuizResults,
  finalizeQuizAllocation,
  getQuizAllocation,
  getQuizAttemptDetail,
  getQuizAttemptsAndMonitor,
  getQuizDetail,
  getQuizResults,
  getQuizSecurityEvents,
  listQuizOptions,
  listQuizzes,
  publishQuiz,
  reopenQuiz,
  rotateQuizUnlockSecret,
  syncQuizMarksToResults,
  updateQuiz,
  updateQuizAccessPin,
} from '../services/quiz.service.js';
import {
  exportDepartmentRanking,
  getAuthorizedDepartments,
  getDepartmentRanking,
} from '../services/departmentRanking.service.js';
import { assignmentForTeacher } from '../services/teacherScope.service.js';

export const options = asyncHandler(async (req, res) => {
  res.json(await listQuizOptions(req.user.id));
});

export const allocation = asyncHandler(async (req, res) => {
  const offering = await assignmentForTeacher(req.user.id, req.valid.params.assignmentId);
  res.json(await getQuizAllocation(offering._id));
});

export const finalizeAllocation = asyncHandler(async (req, res) => {
  const data = await finalizeQuizAllocation(req.user.id, req.valid.params.assignmentId);
  audit({
    req,
    action: 'teacher.quiz_allocation_finalized',
    targetType: 'CourseOffering',
    targetId: req.valid.params.assignmentId,
    meta: { allocated: data.allocation?.allocatedMarks, policy: data.allocation?.policyQuizMarks },
  });
  res.json(data);
});

export const list = asyncHandler(async (req, res) => {
  res.json(await listQuizzes(req.user.id, req.valid.query));
});

export const create = asyncHandler(async (req, res) => {
  const quiz = await createQuiz(req.user.id, req.valid.params.assignmentId, req.body);
  audit({
    req,
    action: 'teacher.quiz_created',
    targetType: 'Quiz',
    targetId: quiz.id,
    meta: { offeringId: quiz.assignmentId, totalMarks: quiz.totalMarks },
  });
  res.status(201).json({ quiz });
});

export const detail = asyncHandler(async (req, res) => {
  res.json({ quiz: await getQuizDetail(req.user.id, req.valid.params.quizId) });
});

export const update = asyncHandler(async (req, res) => {
  const quiz = await updateQuiz(req.user.id, req.valid.params.quizId, req.body);
  audit({
    req,
    action: 'teacher.quiz_updated',
    targetType: 'Quiz',
    targetId: quiz.id,
    meta: { totalMarks: quiz.totalMarks },
  });
  res.json({ quiz });
});

export const remove = asyncHandler(async (req, res) => {
  const result = await deleteQuiz(req.user.id, req.valid.params.quizId);
  audit({
    req,
    action: result.archived ? 'teacher.quiz_archived' : 'teacher.quiz_deleted',
    targetType: 'Quiz',
    targetId: req.valid.params.quizId,
  });
  res.json(result);
});

export const duplicate = asyncHandler(async (req, res) => {
  const quiz = await duplicateQuiz(req.user.id, req.valid.params.quizId);
  audit({
    req,
    action: 'teacher.quiz_duplicated',
    targetType: 'Quiz',
    targetId: quiz.id,
    meta: { sourceQuizId: req.valid.params.quizId },
  });
  res.status(201).json({ quiz });
});

export const publish = asyncHandler(async (req, res) => {
  const quiz = await publishQuiz(req.user.id, req.valid.params.quizId);
  audit({
    req,
    action: 'teacher.quiz_published',
    targetType: 'Quiz',
    targetId: quiz.id,
    meta: { status: quiz.status },
  });
  res.json({ quiz });
});

export const close = asyncHandler(async (req, res) => {
  const quiz = await closeQuiz(req.user.id, req.valid.params.quizId);
  audit({
    req,
    action: 'teacher.quiz_closed',
    targetType: 'Quiz',
    targetId: quiz.id,
  });
  res.json({ quiz });
});

export const archive = asyncHandler(async (req, res) => {
  const quiz = await archiveQuiz(req.user.id, req.valid.params.quizId);
  audit({
    req,
    action: 'teacher.quiz_archived',
    targetType: 'Quiz',
    targetId: quiz.id,
  });
  res.json({ quiz });
});

export const reopen = asyncHandler(async (req, res) => {
  const quiz = await reopenQuiz(req.user.id, req.valid.params.quizId, req.body);
  audit({
    req,
    action: 'teacher.quiz_reopened',
    targetType: 'Quiz',
    targetId: quiz.id,
  });
  res.json({ quiz });
});

export const rotateUnlock = asyncHandler(async (req, res) => {
  const data = await rotateQuizUnlockSecret(req.user.id, req.valid.params.quizId, req.body.secret);
  audit({
    req,
    action: 'teacher.quiz_unlock_secret_updated',
    targetType: 'Quiz',
    targetId: req.valid.params.quizId,
  });
  res.json(data);
});

export const setAccessPin = asyncHandler(async (req, res) => {
  const data = await updateQuizAccessPin(req.user.id, req.valid.params.quizId, req.body.pin);
  audit({
    req,
    action: 'teacher.quiz_access_pin_updated',
    targetType: 'Quiz',
    targetId: req.valid.params.quizId,
    meta: { enabled: data.hasAccessPin },
  });
  res.json(data);
});

export const syncMarks = asyncHandler(async (req, res) => {
  const quiz = await getQuizDetail(req.user.id, req.valid.params.quizId);
  const sync = await syncQuizMarksToResults(quiz.assignmentId, req.user.id);
  audit({
    req,
    action: 'teacher.quiz_marks_synced',
    targetType: 'CourseOffering',
    targetId: quiz.assignmentId,
    meta: sync,
  });
  res.json({ sync, allocation: await getQuizAllocation(quiz.assignmentId) });
});

export const results = asyncHandler(async (req, res) => {
  res.json(await getQuizResults(req.user.id, req.valid.params.quizId, req.valid.query));
});

export const exportResults = asyncHandler(async (req, res) => {
  const report = await exportQuizResults(req.user.id, req.valid.params.quizId, req.valid.query.format);
  audit({
    req,
    action: 'teacher.quiz_results_exported',
    targetType: 'Quiz',
    targetId: req.valid.params.quizId,
    meta: { format: req.valid.query.format, rows: report.rowCount },
  });
  res.setHeader('Content-Type', report.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
  res.setHeader('X-Export-Rows', String(report.rowCount));
  res.send(report.buffer);
});

export const attempts = asyncHandler(async (req, res) => {
  res.json(await getQuizAttemptsAndMonitor(req.user.id, req.valid.params.quizId));
});

export const attemptDetail = asyncHandler(async (req, res) => {
  res.json(await getQuizAttemptDetail(req.user.id, req.valid.params.quizId, req.valid.params.attemptId));
});

export const extraTime = asyncHandler(async (req, res) => {
  const data = await addExtraTimeToAttempt(
    req.user.id,
    req.valid.params.quizId,
    req.valid.params.attemptId,
    req.body,
    req,
  );
  res.json(data);
});

export const rebindDevice = asyncHandler(async (req, res) => {
  const data = await authorizeDeviceRebind(
    req.user.id,
    req.valid.params.quizId,
    req.valid.params.attemptId,
    req.body,
    req,
  );
  res.json(data);
});

export const securityEvents = asyncHandler(async (req, res) => {
  res.json(await getQuizSecurityEvents(req.user.id, req.valid.params.quizId));
});

export const rankingDepartments = asyncHandler(async (req, res) => {
  res.json({ departments: await getAuthorizedDepartments(req.user.id) });
});

export const ranking = asyncHandler(async (req, res) => {
  res.json(await getDepartmentRanking(req.user.id, req.valid.query));
});

export const exportRanking = asyncHandler(async (req, res) => {
  const report = await exportDepartmentRanking(req.user.id, req.valid.query, req.valid.query.format || 'xlsx');
  audit({
    req,
    action: 'teacher.department_ranking_exported',
    targetType: 'Department',
    targetId: req.valid.query.departmentId || 'default',
    meta: { format: req.valid.query.format || 'xlsx', rows: report.rowCount },
  });
  res.setHeader('Content-Type', report.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${report.filename}"`);
  res.setHeader('X-Export-Rows', String(report.rowCount));
  res.send(report.buffer);
});
