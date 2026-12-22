import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';
import { extractBearerToken, verifyQuizAttemptToken, verifyQuizVerifyToken } from '../services/quizToken.service.js';
import {
  getAttemptState,
  getPublicQuizMeta,
  getStudentResultPdf,
  recordAttemptSecurityEvent,
  saveAttemptAnswer,
  saveAttemptAnswersBulk,
  startPublicQuizAttempt,
  submitPublicQuizAttempt,
  unlockAttemptFullscreen,
  verifyPublicQuizAccess,
} from '../services/publicQuiz.service.js';

function requireAttemptToken(req) {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'ATTEMPT_TOKEN_MISSING', 'Please verify your Student ID and course code to access this examination.');
  }
  return verifyQuizAttemptToken(token);
}

function requireVerifyToken(req) {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'QUIZ_TOKEN_MISSING', 'Please verify your Student ID and course code first.');
  }
  return verifyQuizVerifyToken(token);
}

export const meta = asyncHandler(async (req, res) => {
  res.json(await getPublicQuizMeta(req.valid.params.quizId, req.valid.params.hash));
});

export const verify = asyncHandler(async (req, res) => {
  res.json(await verifyPublicQuizAccess(req.valid.params.quizId, req.valid.params.hash, req.body));
});

export const start = asyncHandler(async (req, res) => {
  const payload = requireVerifyToken(req);
  const data = await startPublicQuizAttempt(req.valid.params.quizId, req.valid.params.hash, payload, {
    userAgent: req.get('user-agent') || '',
    viewportWidth: req.body.viewportWidth,
    viewportHeight: req.body.viewportHeight,
    platform: req.body.platform || '',
    ip: req.ip || '',
  });
  res.status(data.resumed ? 200 : 201).json(data);
});

export const attemptState = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(await getAttemptState(req.valid.params.attemptId, payload));
});

export const saveAnswer = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(
    await saveAttemptAnswer(
      req.valid.params.attemptId,
      req.valid.params.questionId,
      req.body,
      payload,
    ),
  );
});

export const saveAnswersBulk = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(await saveAttemptAnswersBulk(req.valid.params.attemptId, req.body.answers, payload));
});

export const recordEvent = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(await recordAttemptSecurityEvent(req.valid.params.attemptId, req.body, payload));
});

export const unlock = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(await unlockAttemptFullscreen(req.valid.params.attemptId, req.body.secret, payload));
});

export const submit = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  res.json(await submitPublicQuizAttempt(req.valid.params.attemptId, payload));
});

export const resultPdf = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const { buffer, filename } = await getStudentResultPdf(req.valid.params.attemptId, payload);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});
