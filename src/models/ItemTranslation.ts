import { model, Schema, type InferSchemaType } from 'mongoose';
import { itemTranslationSchema } from '../validators/chapterValidator.js';
import { languages } from '../types/content.js';

const schema = new Schema(
  {
    item: { type: Schema.Types.ObjectId, ref: 'Item', required: true },
    lang: { type: String, enum: languages, required: true },
    text: { type: String, required: true },
  },
  { timestamps: true },
);

schema.index({ item: 1, lang: 1 }, { unique: true });
schema.pre('validate', function () {
  itemTranslationSchema.parse(this.toObject());
});

export type ItemTranslationDocument = InferSchemaType<typeof schema>;
export const ItemTranslation = model<ItemTranslationDocument>('ItemTranslation', schema);
