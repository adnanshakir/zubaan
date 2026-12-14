// Saved attempts may predate the public field names. Normalize copies without rewriting history.
export function publicChapterSnapshot(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(publicChapterSnapshot);
  if (!value || typeof value !== 'object') return value;
  const source = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(source)) {
    if (key === 'lessonId') continue;
    const name = key === 'hi' ? 'native' : key === 'promptHi' ? 'promptNative' : key;
    if (name !== key && name in source) continue;
    result[name] = publicChapterSnapshot(child);
  }
  const meta = source.meta as { chapterSlug?: string; order?: number; role?: string } | undefined;
  if (meta?.role === 'challenge') {
    result.chapterSlug = source.chapterSlug ?? meta.chapterSlug;
    result.lessonOrder = source.lessonOrder ?? meta.order;
    result.lang = source.lang ?? 'hi';
  }
  return result;
}
