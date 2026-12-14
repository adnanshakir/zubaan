import type { HydratedDocument, Types } from 'mongoose';
import { placementHi } from '../content/placement/hi.js';
import {
  PLACEMENT_FREE_SECONDS,
  PLACEMENT_INSTRUCTIONS_EN,
  getPlacementItemsFor,
} from '../content/placement/items.js';
import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import {
  TIER_PASS_COUNT,
  computePlacement,
  isPlacementLevel,
  validatePlacementAnswers,
  type PlacementAnswer,
  type PlacementLevel,
} from '../utils/placement.js';
import { resolveLang } from './contentLanguage.js';
import type {
  PlacementLevelInput,
  PlacementResultInput,
} from '../validators/placementValidator.js';

type PlacementUser = HydratedDocument<UserDocument> & { _id: Types.ObjectId };

function assertPlacementInitialized(user: PlacementUser): asserts user is PlacementUser & {
  placement: NonNullable<UserDocument['placement']>;
} {
  if (!user.placement) {
    throw new ApiError(500, 'User placement is not initialized');
  }
}

function resolveSelfLevel(user: Pick<UserDocument, 'level' | 'placement'>): PlacementLevel {
  const candidate = user.placement?.selfReported ?? user.level;
  return isPlacementLevel(candidate) ? candidate : 'beginner';
}

export function getPlacementData(
  user: Pick<UserDocument, 'nativeLanguage' | 'level' | 'placement'>,
  requestedLang?: string,
) {
  const lang = resolveLang(requestedLang, user);
  const translation = lang === placementHi.lang ? placementHi : undefined;
  if (!translation) {
    throw new ApiError(404, 'Placement translation not found', 'TRANSLATION_NOT_FOUND');
  }

  const selfLevel = resolveSelfLevel(user);
  const items = getPlacementItemsFor(selfLevel).map((item) => ({
    id: item.id,
    tier: item.tier,
    kind: item.kind,
    ...(item.prompt ? { prompt: item.prompt } : {}),
    ...(item.text ? { text: item.text } : {}),
    ...(item.options ? { options: item.options } : {}),
    ...(item.correct ? { correct: item.correct } : {}),
    ...(translation.items[item.id] ? { native: translation.items[item.id] } : {}),
  }));

  return {
    lang,
    ladder: { passCount: TIER_PASS_COUNT },
    total: items.length,
    instructions: {
      mcq: PLACEMENT_INSTRUCTIONS_EN.mcq,
      listen_pick: PLACEMENT_INSTRUCTIONS_EN.listen_pick,
      read_aloud: PLACEMENT_INSTRUCTIONS_EN.read_aloud,
      free: {
        en: PLACEMENT_INSTRUCTIONS_EN.free,
        native: translation.instructions.free,
      },
    },
    items,
    free: { maxSeconds: PLACEMENT_FREE_SECONDS },
  };
}

export async function recordPlacementResult(user: PlacementUser, input: PlacementResultInput) {
  assertPlacementInitialized(user);
  const selfLevel = resolveSelfLevel(user);
  const answers = input.answers as readonly PlacementAnswer[];
  const validationError = validatePlacementAnswers(answers, selfLevel);
  if (validationError) throw new ApiError(400, validationError);

  const outcome = computePlacement(answers, selfLevel);
  user.placement.measured = outcome.level;
  user.placement.source = 'test';
  user.placement.completedAt = new Date();
  const sample = input.sample?.trim();
  user.placement.sample = sample && /[A-Za-z]/.test(sample) ? sample : undefined;
  await user.save();

  return outcome;
}

export async function setPlacementLevel(user: PlacementUser, input: PlacementLevelInput) {
  assertPlacementInitialized(user);
  user.placement.measured = input.level as PlacementLevel;
  user.placement.source = input.source;
  user.placement.completedAt = new Date();
  await user.save();
  return { level: input.level };
}
