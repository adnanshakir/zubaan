import { model, Schema, type InferSchemaType } from 'mongoose';
import { chapterSchema } from '../validators/chapterValidator.js';
import { levels } from '../types/content.js';
import { exerciseTypes, recipeRoles } from '../validators/chapterValidator.js';

const schema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    version: { type: String, default: '1' },
    title: { type: String, required: true },
    canDo: { type: String, required: true },
    level: { type: String, enum: levels, required: true },
    order: { type: Number, required: true, min: 1, validate: Number.isInteger },
    hintsDefault: {
      type: Boolean,
      default: function (this: { level: string }) {
        return this.level === 'beginner';
      },
    },
    testOutScore: { type: Number, required: true, min: 1, max: 100, validate: Number.isInteger },
    exerciseSlugs: { type: [String], default: undefined },
    dialogue: { type: Schema.Types.Mixed },
    lessons: {
      type: [
        new Schema(
          {
            order: { type: Number, required: true, min: 1, validate: Number.isInteger },
            role: { type: String, enum: recipeRoles, required: true },
            title: { type: String, required: true },
            length: { type: Number, required: true, min: 1, validate: Number.isInteger },
            exerciseTypes: { type: [String], enum: exerciseTypes, required: true },
            difficulty: {
              type: new Schema(
                {
                  min: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
                  max: { type: Number, required: true, min: 1, max: 5, validate: Number.isInteger },
                },
                { _id: false },
              ),
              required: true,
            },
            dialogueLessonSlug: { type: String },
          },
          { _id: false },
        ),
      ],
      required: true,
    },
  },
  { timestamps: true },
);

schema.index({ level: 1, order: 1 });
schema.pre('validate', function () {
  chapterSchema.parse(this.toObject());
});

export type ChapterDocument = InferSchemaType<typeof schema>;
export const Chapter = model<ChapterDocument>('Chapter', schema);
