import mongoose from 'mongoose';
import crypto from 'node:crypto';

const { Schema } = mongoose;

export const QUIZ_TYPES = ['mcq_single', 'mcq_multiple', 'true_false', 'matching'];
export const QUIZ_STATUSES = ['draft', 'published', 'closed', 'archived'];

const quizOptionSchema = new Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false },
);

const matchingPairSchema = new Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    rightKey: { type: String, required: true, trim: true, maxlength: 64 },
    left: { type: String, required: true, trim: true, maxlength: 500 },
    right: { type: String, required: true, trim: true, maxlength: 500 },
    marks: { type: Number, min: 0.01, max: 1000, default: null },
  },
  { _id: false },
);

const questionSchema = new Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 64 },
    order: { type: Number, required: true, min: 0 },
    type: { type: String, enum: QUIZ_TYPES, required: true },
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    marks: { type: Number, required: true, min: 0.01, max: 1000 },
    explanation: { type: String, default: '', trim: true, maxlength: 2000 },
    partialCredit: { type: Boolean, default: true },
    options: { type: [quizOptionSchema], default: [] },
    correctOptionIds: { type: [String], default: [] },
    correctBoolean: { type: Boolean, default: null },
    matchingPairs: { type: [matchingPairSchema], default: [] },
  },
  { _id: false },
);

const quizSchema = new Schema(
  {
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    department: { type: Schema.Types.ObjectId, ref: 'Department', required: true, index: true },
    program: { type: Schema.Types.ObjectId, ref: 'Program', required: true, index: true },
    academicYear: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true, index: true },
    term: { type: String, trim: true, maxlength: 60, default: '' },
    level: { type: Number, min: 1, max: 20, default: null },
    teacher: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },

    title: { type: String, required: true, trim: true, maxlength: 180 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    instructions: { type: String, default: '', trim: true, maxlength: 4000 },

    questions: { type: [questionSchema], default: [] },
    totalMarks: { type: Number, required: true, min: 0, max: 1000, default: 0 },
    passMarks: { type: Number, required: true, min: 0, max: 1000, default: 0 },
    durationMinutes: { type: Number, required: true, min: 1, max: 480, default: 30 },

    opensAt: { type: Date, default: null },
    closesAt: { type: Date, default: null },
    status: { type: String, enum: QUIZ_STATUSES, default: 'draft', index: true },
    publicCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 60,
      match: /^[A-Z0-9][A-Z0-9_-]{1,59}$/,
    },
    publicHash: {
      type: String,
      trim: true,
      maxlength: 64,
      default: () => crypto.randomBytes(16).toString('hex'),
    },

    randomizeQuestions: { type: Boolean, default: true },
    randomizeOptions: { type: Boolean, default: true },
    showResultsImmediately: { type: Boolean, default: true },
    showCorrectAnswers: { type: Boolean, default: false },
    fullscreenRequired: { type: Boolean, default: true },
    strictSecurity: { type: Boolean, default: true },

    unlockSecretHash: { type: String, select: false, default: null },
    hasUnlockSecret: { type: Boolean, default: false },
    unlockSecretUpdatedAt: { type: Date, default: null },

    accessPinHash: { type: String, select: false, default: null },
    hasAccessPin: { type: Boolean, default: false },

    maxAttempts: { type: Number, default: 1, immutable: true },
    allocationLocked: { type: Boolean, default: false },
    attemptCount: { type: Number, min: 0, default: 0 },
    completedAttemptCount: { type: Number, min: 0, default: 0 },
    loggedInStudents: {
      type: [
        {
          student: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
      _id: false,
    },

    duplicatedFrom: { type: Schema.Types.ObjectId, ref: 'Quiz', default: null },
    publishedAt: { type: Date, default: null },
    closedAt: { type: Date, default: null },
    archivedAt: { type: Date, default: null },
    archivedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    reopenedAt: { type: Date, default: null },
    reopenedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

quizSchema.index({ offering: 1, status: 1, createdAt: -1 });
quizSchema.index({ teacher: 1, status: 1, createdAt: -1 });
quizSchema.index({ academicYear: 1, program: 1, department: 1 });
quizSchema.index({ publicCode: 1 }, { unique: true });
quizSchema.index(
  { publicHash: 1 },
  { unique: true, partialFilterExpression: { publicHash: { $type: 'string' } } },
);

export function quizEffectiveStatus(quiz, now = new Date()) {
  if (!quiz) return 'draft';
  if (quiz.status === 'archived') return 'archived';
  if (quiz.status === 'draft') return 'draft';
  if (quiz.status === 'closed') return 'completed';
  if (quiz.opensAt && now < new Date(quiz.opensAt)) return 'scheduled';
  if (quiz.closesAt && now > new Date(quiz.closesAt)) return 'completed';
  return 'live';
}

export function isQuizOpenForStart(quiz, now = new Date()) {
  if (!quiz || quiz.status !== 'published') return false;
  if (quiz.opensAt && now < new Date(quiz.opensAt)) return false;
  if (quiz.closesAt && now > new Date(quiz.closesAt)) return false;
  return true;
}

export const Quiz = mongoose.model('Quiz', quizSchema);
