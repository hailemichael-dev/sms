import { Router } from 'express';
import { validate } from '../middleware/validate.js';
import { codeLimiter } from '../middleware/rateLimit.js';
import {
  attemptOnlyParamSchema,
  attemptQuestionParamSchema,
  attemptUnlockSchema,
  publicQuizParamSchema,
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

r.get('/quizzes/:quizId/:hash', validate(publicQuizParamSchema, 'params'), meta);
r.post(
  '/quizzes/:quizId/:hash/verify',
  codeLimiter,
  validate(publicQuizParamSchema, 'params'),
  validate(publicQuizVerifySchema),
  verify,
);
r.post(
  '/quizzes/:quizId/:hash/start',
  codeLimiter,
  validate(publicQuizParamSchema, 'params'),
  validate(publicQuizStartSchema),
  start,
);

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
  codeLimiter,
  validate(attemptOnlyParamSchema, 'params'),
  validate(attemptUnlockSchema),
  unlock,
);
r.post('/quizzes/attempts/:attemptId/submit', validate(attemptOnlyParamSchema, 'params'), submit);
r.get('/quizzes/attempts/:attemptId/result.pdf', validate(attemptOnlyParamSchema, 'params'), resultPdf);

export default r;
