import { model, Schema, type InferSchemaType } from 'mongoose';

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    chapterSlug: { type: String, required: true },
    lessonOrder: { type: Number, required: true },
    bestScore: { type: Number, required: true, default: 0 },
    lastScore: { type: Number, required: true, default: 0 },
    attempts: { type: Number, required: true, default: 0 },
    passed: { type: Boolean, required: true, default: false },
    passedAt: { type: Date },
    testedOut: { type: Boolean, required: true, default: false },
    attemptIds: { type: [Schema.Types.ObjectId], default: [] },
  },
  { timestamps: true },
);
schema.index({ userId: 1, chapterSlug: 1, lessonOrder: 1 }, { unique: true });
export type ChapterProgressDocument = InferSchemaType<typeof schema>;
export const ChapterProgress = model<ChapterProgressDocument>('ChapterProgress', schema);
