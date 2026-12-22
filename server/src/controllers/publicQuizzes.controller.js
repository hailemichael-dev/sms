import { asyncHandler } from '../utils/asyncHandler.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { extractBearerToken, verifyQuizAttemptToken, verifyQuizVerifyToken } from '../services/quizToken.service.js';
import {
  deviceCookieName,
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

function deviceCookieOptions(maxAgeMs = 24 * 60 * 60 * 1000) {
  return {
    httpOnly: true,
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    secure: env.NODE_ENV === 'production',
    path: '/api/public/quizzes',
    maxAge: maxAgeMs,
  };
}

function readDeviceToken(req, attemptId = null) {
  const headerToken = req.get('x-quiz-device-token');
  if (headerToken) return headerToken.trim();
  if (attemptId && req.cookies?.[deviceCookieName(attemptId)]) {
    return String(req.cookies[deviceCookieName(attemptId)]);
  }
  // Fallback when verifying by quizCode before attemptId is known on client:
  // scan any `qdb_` cookie? Better: pass attemptId cookie name explicitly if known.
  return null;
}

function findAnyDeviceCookie(req) {
  const headerToken = req.get('x-quiz-device-token');
  if (headerToken) return headerToken.trim();
  const cookies = req.cookies || {};
  for (const [k, v] of Object.entries(cookies)) {
    if (k.startsWith('qdb_') && v) return String(v);
  }
  return null;
}

function requireAttemptToken(req) {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'ATTEMPT_TOKEN_MISSING', 'Please verify your Student ID to access this examination.');
  }
  return verifyQuizAttemptToken(token);
}

function requireVerifyToken(req) {
  const token = extractBearerToken(req);
  if (!token) {
    throw new AppError(401, 'QUIZ_TOKEN_MISSING', 'Please verify your Student ID first.');
  }
  return verifyQuizVerifyToken(token);
}

export const meta = asyncHandler(async (req, res) => {
  res.json(await getPublicQuizMeta(req.valid.params.quizCode));
});

export const verify = asyncHandler(async (req, res) => {
  // Prefer explicit attempt-specific cookie when returning from same browser
  const candidateToken = findAnyDeviceCookie(req);
  const data = await verifyPublicQuizAccess(req.valid.params.quizCode, req.body, candidateToken);
  if (data.newDeviceToken && data.attempt?.attemptId) {
    res.cookie(deviceCookieName(data.attempt.attemptId), data.newDeviceToken, deviceCookieOptions());
    res.json({ ...data, deviceToken: data.newDeviceToken });
    return;
  }
  if (data.state === 'completed' && data.result?.attemptId) {
    res.clearCookie(deviceCookieName(data.result.attemptId), deviceCookieOptions(0));
  }
  res.json(data);
});

export const start = asyncHandler(async (req, res) => {
  const payload = requireVerifyToken(req);
  const candidateToken = findAnyDeviceCookie(req);
  const data = await startPublicQuizAttempt(
    req.valid.params.quizCode,
    payload,
    {
      userAgent: req.get('user-agent') || '',
      viewportWidth: req.body.viewportWidth,
      viewportHeight: req.body.viewportHeight,
      platform: req.body.platform || '',
      deviceLabel: req.body.deviceLabel || '',
      ip: req.ip || '',
    },
    candidateToken,
  );
  if (data.deviceToken && data.attempt?.attemptId) {
    res.cookie(deviceCookieName(data.attempt.attemptId), data.deviceToken, deviceCookieOptions());
  }
  res.status(data.resumed ? 200 : 201).json(data);
});

export const attemptState = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  const data = await getAttemptState(req.valid.params.attemptId, payload, deviceToken);
  if (data.state === 'completed') {
    res.clearCookie(deviceCookieName(req.valid.params.attemptId), deviceCookieOptions(0));
  }
  res.json(data);
});

export const saveAnswer = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  res.json(
    await saveAttemptAnswer(
      req.valid.params.attemptId,
      req.valid.params.questionId,
      req.body,
      payload,
      deviceToken,
    ),
  );
});

export const saveAnswersBulk = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  res.json(await saveAttemptAnswersBulk(req.valid.params.attemptId, req.body.answers, payload, deviceToken));
});

export const recordEvent = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  res.json(await recordAttemptSecurityEvent(req.valid.params.attemptId, req.body, payload, deviceToken));
});

export const unlock = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  res.json(await unlockAttemptFullscreen(req.valid.params.attemptId, req.body.secret, payload, deviceToken));
});

export const submit = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const deviceToken = readDeviceToken(req, req.valid.params.attemptId);
  const data = await submitPublicQuizAttempt(req.valid.params.attemptId, payload, deviceToken);
  if (data.releaseDevice) {
    res.clearCookie(deviceCookieName(req.valid.params.attemptId), deviceCookieOptions(0));
  }
  res.json(data);
});

export const resultPdf = asyncHandler(async (req, res) => {
  const payload = requireAttemptToken(req);
  const { buffer, filename } = await getStudentResultPdf(req.valid.params.attemptId, payload);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(buffer);
});
