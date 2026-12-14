import type { UserDocument } from '../models/User.js';

export function resolvedUserLevel(user: Pick<UserDocument, 'level' | 'placement'>): string {
  return user.placement?.measured ?? user.placement?.selfReported ?? user.level;
}
