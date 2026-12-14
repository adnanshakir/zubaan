import type { UserDocument } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';

import { contentLanguages } from '../types/content.js';

type SupportedLang = (typeof contentLanguages)[number];

export function resolveLang(
  requested: string | undefined,
  user: Pick<UserDocument, 'nativeLanguage'>,
): string {
  if (requested !== undefined) {
    if (!contentLanguages.includes(requested as SupportedLang)) {
      throw new ApiError(400, `Language is not supported: ${requested}`, 'LANG_NOT_SUPPORTED');
    }
    return requested;
  }
  return contentLanguages.includes(user.nativeLanguage as SupportedLang)
    ? user.nativeLanguage
    : 'hi';
}
