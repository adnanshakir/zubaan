import { model, Schema, type InferSchemaType } from 'mongoose';
import { learnerItemSchema } from '../validators/chapterValidator.js';

const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    itemSlug: { type: String, required: true },
    strength: { type: Number, min: 0, max: 5, default: 0, validate: Number.isInteger },
    correct: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    wrong: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    lastSeenAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ userId: 1, itemSlug: 1 }, { unique: true });
schema.pre('validate', function () {
  learnerItemSchema.parse(this.toObject());
});

export type LearnerItemDocument = InferSchemaType<typeof schema>;
export const LearnerItem = model<LearnerItemDocument>('LearnerItem', schema);
