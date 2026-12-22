import mongoose from 'mongoose';
import { QUIZ_TYPES } from './Quiz.js';

const { Schema } = mongoose;

export const ATTEMPT_STATUSES = ['in_progress', 'locked', 'submitted', 'expired_submitted'];

export const VIOLATION_TYPES = [
  'fullscreen_exit',
  'tab_hidden',
  'window_blur',
  'window_focus',
  'page_hide',
  'escape_pressed',
  'f11_pressed',
  'navigated_away',
  'shortcut_blocked',
  'context_menu',
  'copy_paste',
  'connection_lost',
  'connection_restored',
  'unlock_failed',
  'unlock_succeeded',
  'device_rebind_authorized',
  'device_mismatch_blocked',
  'extra_time_added',
];

const snapshotOptionSchema = new Schema(
  {
    id: { type: String, required: true },
    text: { type: String, required: true },
  },
  { _id: false },
);

const snapshotPairSchema = new Schema(
  {
    id: { type: String, required: true },
    rightKey: { type: String, required: true },
    left: { type: String, required: true },
    right: { type: String, required: true },
    marks: { type: Number, default: null },
  },
  { _id: false },
);

const questionSnapshotSchema = new Schema(
  {
    id: { type: String, required: true },
    type: { type: String, enum: QUIZ_TYPES, required: true },
    text: { type: String, required: true },
    marks: { type: Number, required: true },
    explanation: { type: String, default: '' },
    partialCredit: { type: Boolean, default: true },
    options: { type: [snapshotOptionSchema], default: [] },
    optionOrder: { type: [String], default: [] },
    correctOptionIds: { type: [String], default: [] },
    correctBoolean: { type: Boolean, default: null },
    matchingPairs: { type: [snapshotPairSchema], default: [] },
    rightOrder: { type: [String], default: [] },
  },
  { _id: false },
);

const matchingAnswerSchema = new Schema(
  {
    leftId: { type: String, required: true },
    rightKey: { type: String, required: true },
  },
  { _id: false },
);

const savedAnswerSchema = new Schema(
  {
    questionId: { type: String, required: true },
    selectedOptionIds: { type: [String], default: [] },
    booleanAnswer: { type: Boolean, default: null },
    matchingAnswers: { type: [matchingAnswerSchema], default: [] },
    savedAt: { type: Date, default: Date.now },
    revision: { type: Number, min: 1, default: 1 },
  },
  { _id: false },
);

const questionResultSchema = new Schema(
  {
    questionId: { type: String, required: true },
    earnedMarks: { type: Number, required: true, min: 0 },
    maxMarks: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['correct', 'partial', 'incorrect', 'unanswered'], required: true },
    selectedOptionIds: { type: [String], default: [] },
    booleanAnswer: { type: Boolean, default: null },
    matchingAnswers: { type: [matchingAnswerSchema], default: [] },
  },
  { _id: false },
);

const violationSchema = new Schema(
  {
    type: { type: String, enum: VIOLATION_TYPES, required: true },
    detail: { type: String, default: '', trim: true, maxlength: 500 },
    at: { type: Date, default: Date.now },
    meta: { type: Schema.Types.Mixed, default: null },
  },
  { _id: false },
);

const extraTimeAdjustmentSchema = new Schema(
  {
    minutes: { type: Number, required: true, min: 1, max: 240 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    previousExpiresAt: { type: Date, required: true },
    newExpiresAt: { type: Date, required: true },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const quizAttemptSchema = new Schema(
  {
    quiz: { type: Schema.Types.ObjectId, ref: 'Quiz', required: true, index: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true, index: true },
    student: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    studentNumber: { type: String, required: true, trim: true, uppercase: true, maxlength: 40 },
    studentName: { type: String, required: true, trim: true, maxlength: 250 },

    status: { type: String, enum: ATTEMPT_STATUSES, default: 'in_progress', index: true },
    loggedInAt: { type: Date, default: null },
    startedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    submittedAt: { type: Date, default: null },

    currentQuestionIndex: { type: Number, min: 0, default: 0 },
    questionOrder: { type: [String], default: [] },
    questionSnapshot: { type: [questionSnapshotSchema], default: [] },
    answers: { type: [savedAnswerSchema], default: [] },

    maxMarks: { type: Number, required: true, min: 0 },
    passMarks: { type: Number, required: true, min: 0 },
    earnedMarks: { type: Number, default: null },
    percentage: { type: Number, default: null },
    passed: { type: Boolean, default: null },
    correctCount: { type: Number, default: null },
    incorrectCount: { type: Number, default: null },
    partialCount: { type: Number, default: null },
    unansweredCount: { type: Number, default: null },
    questionResults: { type: [questionResultSchema], default: [] },

    violations: { type: [violationSchema], default: [] },
    fullscreenLocked: { type: Boolean, default: false },
    fullscreenLockReason: { type: String, default: '' },
    lockReason: { type: String, default: '' },
    lockedAt: { type: Date, default: null },
    lockCount: { type: Number, min: 0, default: 0 },
    lastAlertedAt: { type: Date, default: null },
    unlockHistory: {
      type: [
        {
          at: { type: Date, default: Date.now },
          reason: { type: String, default: '' },
          violationType: { type: String, default: '' },
          bySecret: { type: Boolean, default: true },
        },
      ],
      default: [],
      _id: false,
    },
    fullscreenViolationCount: { type: Number, min: 0, default: 0 },
    connectionDropCount: { type: Number, min: 0, default: 0 },
    lastActivityAt: { type: Date, default: Date.now },

    // One student — one active examination browser binding (released on submit/expiry)
    activeDeviceBindingHash: { type: String, select: false, default: null },
    activeDeviceBoundAt: { type: Date, default: null },
    activeDeviceLabel: { type: String, default: '', maxlength: 200 },
    deviceReleasedAt: { type: Date, default: null },
    deviceRebindHistory: {
      type: [
        {
          authorizedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
          reason: { type: String, required: true, trim: true, maxlength: 500 },
          previousBoundAt: { type: Date, default: null },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
      _id: false,
    },

    extraTimeMinutes: { type: Number, min: 0, default: 0 },
    extraTimeAdjustments: { type: [extraTimeAdjustmentSchema], default: [] },

    deviceInfo: {
      userAgent: { type: String, default: '', maxlength: 500 },
      viewportWidth: { type: Number, default: null },
      viewportHeight: { type: Number, default: null },
      platform: { type: String, default: '', maxlength: 120 },
      ip: { type: String, default: '', maxlength: 80 },
    },
  },
  { timestamps: true },
);

// Enforces strictly one attempt per student per quiz at the database level.
quizAttemptSchema.index({ quiz: 1, student: 1 }, { unique: true });
quizAttemptSchema.index({ offering: 1, student: 1 });
quizAttemptSchema.index({ quiz: 1, status: 1, submittedAt: -1 });
quizAttemptSchema.index({ quiz: 1, lastActivityAt: -1 });

export const QuizAttempt = mongoose.model('QuizAttempt', quizAttemptSchema);
