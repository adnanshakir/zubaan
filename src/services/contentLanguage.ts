import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

export const SUPPORTED_LANGS = ['hi'] as const;
type SupportedLang = (typeof SUPPORTED_LANGS)[number];

export function resolveLang(
  requested: string | undefined,
  user: Pick<UserDocument, 'nativeLanguage'>,
): string {
  if (requested !== undefined) {
    if (!SUPPORTED_LANGS.includes(requested as SupportedLang)) {
      throw new ApiError(400, `Language is not supported: ${requested}`, 'LANG_NOT_SUPPORTED');
    }
    return requested;
  }
  return SUPPORTED_LANGS.includes(user.nativeLanguage as SupportedLang)
    ? user.nativeLanguage
    : 'hi';
}
