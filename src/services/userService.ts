import type { HydratedDocument } from 'mongoose';
import type { UserDocument } from '../models/User.js';
import { resolvedUserLevel } from '../utils/user-level.js';
import type { UserPatchInput } from '../validators/userValidator.js';

export function getUserProfile(user: UserDocument) {
  const { measured, selfReported, source } = user.placement ?? {};
  return {
    name: user.name ?? null,
    nativeLanguage: user.nativeLanguage,
    goal: user.goal,
    level: resolvedUserLevel(user),
    dailyGoalMinutes: user.dailyGoalMinutes,
    placement:
      measured || selfReported || source
        ? { measured: measured ?? null, selfReported: selfReported ?? null, source: source ?? null }
        : null,
    settings: { unlockAll: user.settings?.unlockAll ?? false },
  };
}

export async function updateUserProfile(
  user: HydratedDocument<UserDocument>,
  input: UserPatchInput,
) {
  if (input.name !== undefined) user.name = input.name || undefined;
  if (input.nativeLanguage !== undefined) user.nativeLanguage = input.nativeLanguage;
  if (input.goal !== undefined) user.goal = input.goal;
  if (input.dailyGoalMinutes !== undefined) user.dailyGoalMinutes = input.dailyGoalMinutes;
  if (input.settings?.unlockAll !== undefined)
    user.set('settings.unlockAll', input.settings.unlockAll);
  if (user.isModified()) await user.save({ validateModifiedOnly: true });
  return getUserProfile(user);
}
