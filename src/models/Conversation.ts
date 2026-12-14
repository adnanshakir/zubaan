import { model, Schema, type InferSchemaType } from 'mongoose';

const correctionSchema = new Schema(
  {
    corrected: {
      type: String,
      required: true,
      trim: true,
    },
    explanation: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      enum: ['grammar', 'tense', 'preposition', 'word_choice', 'other'],
      required: true,
    },
  },
  { _id: false },
);

const conversationMessageSchema = new Schema(
  {
    native: { type: String, trim: true },
    role: {
      type: String,
      enum: ['user', 'ai'],
      required: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
    },
    audioUrl: {
      type: String,
      trim: true,
      default: null,
    },
    correction: {
      type: correctionSchema,
      default: null,
    },
    turnIndex: {
      type: Number,
      default: 0,
      required: true,
    },
    revealHint: {
      type: Boolean,
    },
    outcome: {
      type: String,
      enum: ['exact', 'close', 'off', 'moved_on'],
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  // Enable _id so arrayFilters can target a specific message
  { _id: true },
);

const conversationSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    lessonId: {
      type: Schema.Types.ObjectId,
      ref: 'Chapter',
      required: true,
    },
    attemptId: {
      type: Schema.Types.ObjectId,
      ref: 'LessonAttempt',
    },
    chapterSlug: { type: String },
    lessonOrder: { type: Number },
    status: {
      type: String,
      enum: ['active', 'completed', 'abandoned'],
      required: true,
      default: 'active',
    },
    messages: {
      type: [conversationMessageSchema],
      required: true,
      default: [],
    },
    script: {
      turnIndex: {
        type: Number,
        default: 0,
        required: true,
      },
      attempts: {
        type: Number,
        default: 0,
        required: true,
      },
    },
    playedScript: { type: Schema.Types.Mixed, default: undefined },
    startedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    endedAt: {
      type: Date,
    },
    durationSec: {
      type: Number,
      min: 0,
    },
  },
  {
    timestamps: true,
  },
);

conversationSchema.index({ userId: 1, createdAt: -1 });
conversationSchema.index(
  { attemptId: 1 },
  { unique: true, partialFilterExpression: { chapterSlug: { $exists: true } } },
);

export type ConversationDocument = InferSchemaType<typeof conversationSchema>;

export const Conversation = model<ConversationDocument>('Conversation', conversationSchema);
