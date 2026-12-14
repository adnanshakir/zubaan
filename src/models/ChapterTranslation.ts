import { model, Schema, type InferSchemaType } from 'mongoose';
import { chapterTranslationSchema } from '../validators/chapterValidator.js';
import { languages } from '../types/content.js';

const schema = new Schema(
  {
    chapterId: { type: Schema.Types.ObjectId, ref: 'Chapter', required: true },
    lang: { type: String, enum: languages, required: true },
    data: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

schema.index({ chapterId: 1, lang: 1 }, { unique: true });
schema.pre('validate', function () {
  chapterTranslationSchema.parse(this.toObject());
});

export type ChapterTranslationDocument = InferSchemaType<typeof schema>;
export const ChapterTranslation = model<ChapterTranslationDocument>('ChapterTranslation', schema);
