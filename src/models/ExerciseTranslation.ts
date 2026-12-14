import { model, Schema, type InferSchemaType } from 'mongoose';
import { exerciseTranslationSchema } from '../validators/chapterValidator.js';
import { languages } from '../types/content.js';

const schema = new Schema(
  {
    exerciseId: { type: Schema.Types.ObjectId, ref: 'Exercise', required: true },
    lang: { type: String, enum: languages, required: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  // Speak has no translated payload fields; preserve its valid empty data object.
  { timestamps: true, minimize: false },
);

schema.index({ exerciseId: 1, lang: 1 }, { unique: true });
schema.pre('validate', function () {
  exerciseTranslationSchema.parse(this.toObject());
});

export type ExerciseTranslationDocument = InferSchemaType<typeof schema>;
export const ExerciseTranslation = model<ExerciseTranslationDocument>(
  'ExerciseTranslation',
  schema,
);
