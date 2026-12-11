import { model, Schema, type InferSchemaType } from 'mongoose';
import { exerciseSchema } from '../validators/chapterValidator.js';
import { exerciseTypes, skills } from '../validators/chapterValidator.js';

const schema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    chapterSlug: { type: String, required: true },
    type: { type: String, enum: exerciseTypes, required: true },
    skill: { type: String, enum: skills, required: true },
    difficulty: { type: Number, min: 1, max: 5, required: true, validate: Number.isInteger },
    itemSlugs: { type: [String], required: true },
    content: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

schema.index({ chapterSlug: 1, type: 1, difficulty: 1 });
schema.index({ itemSlugs: 1 });
schema.pre('validate', function () {
  exerciseSchema.parse(this.toObject());
});

export type ExerciseDocument = InferSchemaType<typeof schema>;
export const Exercise = model<ExerciseDocument>('Exercise', schema);
