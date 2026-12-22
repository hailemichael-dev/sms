import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { quizUnlockLimiter, quizVerifyIpLimiter, quizVerifyLimiter } from '../middleware/rateLimit.js';
import {
  attemptOnlyParamSchema,
  attemptQuestionParamSchema,
  attemptUnlockSchema,
  publicQuizCodeParamSchema,
  publicQuizStartSchema,
  publicQuizVerifySchema,
  saveAnswerSchema,
  saveAnswersBulkSchema,
  securityEventSchema,
} from '../validators/quiz.schemas.js';
import {
  attemptState,
  meta,
  recordEvent,
  resultPdf,
  saveAnswer,
  saveAnswersBulk,
  start,
  submit,
  unlock,
  verify,
} from '../controllers/publicQuizzes.controller.js';

const r = Router();

// Register `/quizzes/attempts/...` BEFORE `/quizzes/:quizCode` so Express
// never matches `attempts` as `:quizCode`.
r.get('/quizzes/attempts/:attemptId', validate(attemptOnlyParamSchema, 'params'), attemptState);
r.patch(
  '/quizzes/attempts/:attemptId/answers/:questionId',
  validate(attemptQuestionParamSchema, 'params'),
  validate(saveAnswerSchema),
  saveAnswer,
);
r.post(
  '/quizzes/attempts/:attemptId/answers/bulk',
  validate(attemptOnlyParamSchema, 'params'),
  validate(saveAnswersBulkSchema),
  saveAnswersBulk,
);
r.post(
  '/quizzes/attempts/:attemptId/events',
  validate(attemptOnlyParamSchema, 'params'),
  validate(securityEventSchema),
  recordEvent,
);
r.post(
  '/quizzes/attempts/:attemptId/unlock',
  quizUnlockLimiter,
  validate(attemptOnlyParamSchema, 'params'),
  validate(attemptUnlockSchema),
  unlock,
);
r.post('/quizzes/attempts/:attemptId/submit', validate(attemptOnlyParamSchema, 'params'), submit);
r.get('/quizzes/attempts/:attemptId/result.pdf', validate(attemptOnlyParamSchema, 'params'), resultPdf);

r.get('/quizzes/:quizCode', validate(publicQuizCodeParamSchema, 'params'), meta);
r.post(
  '/quizzes/:quizCode/verify',
  quizVerifyIpLimiter,
  quizVerifyLimiter,
  validate(publicQuizCodeParamSchema, 'params'),
  validate(publicQuizVerifySchema),
  verify,
);
r.post(
  '/quizzes/:quizCode/start',
  quizVerifyIpLimiter,
  validate(publicQuizCodeParamSchema, 'params'),
  validate(publicQuizStartSchema),
  start,
);

export default r;
