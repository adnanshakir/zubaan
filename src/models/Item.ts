import { model, Schema, type InferSchemaType } from 'mongoose';
import { itemSchema } from '../validators/chapterValidator.js';
import { levels } from '../types/content.js';
import { itemKinds } from '../validators/chapterValidator.js';

const schema = new Schema(
  {
    slug: { type: String, required: true, unique: true },
    kind: { type: String, enum: itemKinds, required: true },
    level: { type: String, enum: levels, required: true },
    topics: { type: [String], required: true },
    text: { type: String, required: true },
    traps: {
      type: [
        new Schema(
          { wrong: { type: String, required: true }, note: { type: String, required: true } },
          { _id: false },
        ),
      ],
      default: [],
    },
  },
  { timestamps: true },
);

schema.index({ level: 1, topics: 1 });
schema.pre('validate', function () {
  itemSchema.parse(this.toObject());
});

export type ItemDocument = InferSchemaType<typeof schema>;
export const Item = model<ItemDocument>('Item', schema);
