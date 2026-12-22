import { z } from 'zod';
import { QUIZ_TYPES } from '../models/Quiz.js';
import { VIOLATION_TYPES } from '../models/QuizAttempt.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'That id is not valid.');
const quizCodeRegex = /^[A-Za-z0-9][A-Za-z0-9_-]{1,59}$/;
const page = z.coerce.number().int().min(1).default(1);
const limit = z.coerce.number().int().min(1).max(100).default(20);
const exportFormat = z.enum(['xlsx', 'docx', 'pdf']).default('xlsx');
const nullableDate = z.union([z.null(), z.literal(''), z.coerce.date()]).optional().transform((v) => (v === '' ? null : v));

const quizOptionSchema = z.strictObject({
  id: z.string().trim().min(1).max(64).optional(),
  text: z.string().trim().min(1, 'Option text cannot be empty.').max(1000),
});

const matchingPairSchema = z.strictObject({
  id: z.string().trim().min(1).max(64).optional(),
  rightKey: z.string().trim().min(1).max(64).optional(),
  left: z.string().trim().min(1, 'Column A item cannot be empty.').max(500),
  right: z.string().trim().min(1, 'Column B item cannot be empty.').max(500),
  marks: z.coerce.number().finite().min(0.01, 'Pair marks must be greater than zero.').max(1000).nullable().optional(),
});

const quizQuestionSchema = z.strictObject({
  id: z.string().trim().min(1).max(64).optional(),
  order: z.number().int().min(0).optional(),
  type: z.enum(QUIZ_TYPES),
  text: z.string().trim().min(1, 'Question text is required.').max(2000),
  marks: z.coerce.number().finite().min(0.01, 'Marks must be greater than zero.').max(1000),
  explanation: z.string().trim().max(2000).optional().default(''),
  partialCredit: z.boolean().optional().default(true),
  options: z.array(quizOptionSchema).max(20).optional().default([]),
  correctOptionIds: z.array(z.string().trim().max(64)).max(20).optional().default([]),
  correctBoolean: z.boolean().nullable().optional().default(null),
  matchingPairs: z.array(matchingPairSchema).max(30).optional().default([]),
});

export const quizParamSchema = z.strictObject({ quizId: objectId });
export const quizAttemptParamSchema = z.strictObject({ quizId: objectId, attemptId: objectId });
export const attemptOnlyParamSchema = z.strictObject({ attemptId: objectId });
export const attemptQuestionParamSchema = z.strictObject({
  attemptId: objectId,
  questionId: z.string().trim().min(1).max(64),
});
export const publicQuizCodeParamSchema = z.strictObject({
  quizCode: z.string().trim().regex(quizCodeRegex, 'That quiz code is not valid.'),
});

export const listQuizzesQuerySchema = z.strictObject({
  tab: z.enum(['all', 'draft', 'scheduled', 'live', 'completed', 'history', 'archived']).default('all'),
  search: z.string().trim().max(120).optional(),
  assignmentId: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  academicYear: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  program: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  page,
  limit,
});

export const createQuizSchema = z.strictObject({
  title: z.string().trim().min(2, 'Enter a quiz title.').max(180),
  publicCode: z.union([z.literal(''), z.string().trim().regex(quizCodeRegex, 'Use only letters, numbers, hyphens, or underscores (2–60 chars).')]).optional().transform((v) => (v ? v.toUpperCase() : undefined)),
  description: z.string().trim().max(2000).optional().default(''),
  instructions: z.string().trim().max(4000).optional().default(''),
  questions: z.array(quizQuestionSchema).max(300).optional().default([]),
  passMarks: z.coerce.number().finite().min(0, 'Pass marks cannot be negative.').max(1000).default(0),
  durationMinutes: z.coerce.number().int().min(1, 'Duration must be at least 1 minute.').max(480).default(30),
  opensAt: nullableDate,
  closesAt: nullableDate,
  randomizeQuestions: z.boolean().optional().default(true),
  randomizeOptions: z.boolean().optional().default(true),
  showResultsImmediately: z.boolean().optional().default(true),
  showCorrectAnswers: z.boolean().optional().default(false),
  fullscreenRequired: z.boolean().optional().default(true),
  strictSecurity: z.boolean().optional().default(true),
  unlockSecret: z.string().trim().max(100).optional().default(''),
  accessPin: z.string().trim().max(40).optional().default(''),
});

export const updateQuizSchema = z
  .strictObject({
    title: z.string().trim().min(2).max(180).optional(),
    publicCode: z.string().trim().regex(quizCodeRegex, 'Use only letters, numbers, hyphens, or underscores (2–60 chars).').transform((v) => v.toUpperCase()).optional(),
    description: z.string().trim().max(2000).optional(),
    instructions: z.string().trim().max(4000).optional(),
    questions: z.array(quizQuestionSchema).max(300).optional(),
    passMarks: z.coerce.number().finite().min(0).max(1000).optional(),
    durationMinutes: z.coerce.number().int().min(1).max(480).optional(),
    opensAt: nullableDate,
    closesAt: nullableDate,
    randomizeQuestions: z.boolean().optional(),
    randomizeOptions: z.boolean().optional(),
    showResultsImmediately: z.boolean().optional(),
    showCorrectAnswers: z.boolean().optional(),
    fullscreenRequired: z.boolean().optional(),
    strictSecurity: z.boolean().optional(),
    unlockSecret: z.string().trim().max(100).optional(),
    accessPin: z.string().trim().max(40).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Change at least one field.');

export const reopenQuizSchema = z.strictObject({
  closesAt: nullableDate,
});

export const unlockSecretSchema = z.strictObject({
  secret: z.string().trim().min(4, 'Unlock secret must be at least 4 characters.').max(100),
});

export const accessPinSchema = z.strictObject({
  pin: z.string().trim().max(40).default(''),
});

export const rebindDeviceSchema = z.strictObject({
  reason: z.string().trim().min(5, 'Provide a brief reason for authorizing a new browser.').max(500),
});

export const quizResultsQuerySchema = z.strictObject({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'pass', 'fail', 'missing', 'in_progress', 'locked']).default('all'),
  sortBy: z.enum(['submittedAt', 'score', 'name', 'studentNumber']).default('submittedAt'),
  sortDir: z.enum(['asc', 'desc']).default('desc'),
});

export const quizExportQuerySchema = z.strictObject({
  format: exportFormat,
});

export const extraTimeSchema = z.strictObject({
  minutes: z.coerce.number().int().min(1, 'Add at least 1 minute.').max(240),
  reason: z.string().trim().min(5, 'Provide a brief reason for granting extra time.').max(500),
});

export const departmentRankingQuerySchema = z.strictObject({
  departmentId: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  academicYear: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  term: z.string().trim().max(60).optional().transform((v) => v || undefined),
  program: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  level: z.union([z.coerce.number().int().min(1).max(20), z.literal('')]).optional().transform((v) => (v === '' ? undefined : v)),
  batch: z.union([objectId, z.literal('')]).optional().transform((v) => v || undefined),
  category: z.enum(['all', 'regular', 'extension', '']).optional().transform((v) => (v === 'all' || !v ? undefined : v)),
  search: z.string().trim().max(120).optional(),
  format: exportFormat.optional(),
});

// Public student quiz portal schemas — SINGLE Student ID login (no courseCode required)
export const publicQuizVerifySchema = z.strictObject({
  studentId: z.string().trim().min(2, 'Enter your Student ID.').max(40),
  accessPin: z.string().trim().max(40).optional().default(''),
});

export const publicQuizStartSchema = z.strictObject({
  viewportWidth: z.coerce.number().int().min(0).max(10000).optional(),
  viewportHeight: z.coerce.number().int().min(0).max(10000).optional(),
  platform: z.string().trim().max(120).optional(),
  deviceLabel: z.string().trim().max(200).optional(),
});

const matchingAnswerInput = z.strictObject({
  leftId: z.string().trim().min(1).max(64),
  rightKey: z.string().trim().min(1).max(64),
});

export const saveAnswerSchema = z.strictObject({
  selectedOptionId: z.string().trim().max(64).nullable().optional(),
  selectedOptionIds: z.array(z.string().trim().max(64)).max(20).optional().default([]),
  booleanAnswer: z.boolean().nullable().optional().default(null),
  matchingAnswers: z.array(matchingAnswerInput).max(30).optional().default([]),
  currentQuestionIndex: z.coerce.number().int().min(0).max(500).optional(),
  clientRevision: z.coerce.number().int().min(0).optional(),
});

export const saveAnswersBulkSchema = z.strictObject({
  answers: z
    .array(
      saveAnswerSchema.extend({
        questionId: z.string().trim().min(1).max(64),
      }),
    )
    .max(300),
});

export const securityEventSchema = z.strictObject({
  type: z.enum(VIOLATION_TYPES),
  detail: z.string().trim().max(500).optional().default(''),
  meta: z.record(z.string(), z.unknown()).optional().nullable(),
});

export const attemptUnlockSchema = z.strictObject({
  secret: z.string().trim().min(1, 'Enter the teacher unlock code.').max(100),
});
