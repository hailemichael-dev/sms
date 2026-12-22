import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

// Domain-separated secret so quiz tokens can never be confused with staff SMS access tokens.
const QUIZ_JWT_SECRET = crypto
  .createHmac('sha256', env.CODE_HMAC_SECRET)
  .update('sms-quiz-portal-jwt-v1')
  .digest('hex');

export function signQuizVerifyToken({ quizId, publicCode, hash = '', offeringId, studentId, studentNumber }) {
  return jwt.sign(
    {
      purpose: 'quiz_verify',
      quizId: String(quizId),
      publicCode: String(publicCode || '').toUpperCase(),
      hash: String(hash || '').toLowerCase(),
      offeringId: String(offeringId),
      studentId: String(studentId),
      studentNumber: String(studentNumber).toUpperCase(),
    },
    QUIZ_JWT_SECRET,
    { expiresIn: '2h', issuer: 'sms-quiz' },
  );
}

export function verifyQuizVerifyToken(token) {
  try {
    const payload = jwt.verify(token, QUIZ_JWT_SECRET, { issuer: 'sms-quiz' });
    if (payload?.purpose !== 'quiz_verify' || !payload.quizId || !payload.studentId) {
      throw new Error('invalid purpose');
    }
    return payload;
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      throw new AppError(401, 'QUIZ_TOKEN_EXPIRED', 'Your verification session expired. Please verify your Student ID again.');
    }
    throw new AppError(401, 'QUIZ_TOKEN_INVALID', 'Invalid quiz verification session. Please verify your Student ID again.');
  }
}

export function signQuizAttemptToken({ attemptId, quizId, publicCode, hash = '', offeringId, studentId, studentNumber }) {
  return jwt.sign(
    {
      purpose: 'quiz_attempt',
      attemptId: String(attemptId),
      quizId: String(quizId),
      publicCode: String(publicCode || '').toUpperCase(),
      hash: String(hash || '').toLowerCase(),
      offeringId: String(offeringId),
      studentId: String(studentId),
      studentNumber: String(studentNumber).toUpperCase(),
    },
    QUIZ_JWT_SECRET,
    { expiresIn: '24h', issuer: 'sms-quiz' },
  );
}

export function verifyQuizAttemptToken(token) {
  try {
    const payload = jwt.verify(token, QUIZ_JWT_SECRET, { issuer: 'sms-quiz' });
    if (payload?.purpose !== 'quiz_attempt' || !payload.attemptId || !payload.quizId || !payload.studentId) {
      throw new Error('invalid purpose');
    }
    return payload;
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      throw new AppError(401, 'ATTEMPT_TOKEN_EXPIRED', 'Your examination session expired. Please verify your Student ID and course code to resume or view your result.');
    }
    throw new AppError(401, 'ATTEMPT_TOKEN_INVALID', 'Invalid examination session. Please verify your Student ID and course code.');
  }
}

export function extractBearerToken(req) {
  const header = req.get('authorization') || '';
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  return header.slice(7).trim() || null;
}
