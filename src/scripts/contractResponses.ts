import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export type ContractResponse = { path: string; body: unknown };
export function assertResponseContract(body: unknown, path: string): void {
  const chapterResponse =
    path.includes('/chapters') ||
    path.includes('/conversations') ||
    (body !== null && typeof body === 'object' && 'chapterSlug' in body);
  function walk(value: unknown, location: string, chapterContext = chapterResponse) {
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    const meta = record.meta;
    const isChapter =
      chapterContext ||
      'chapterSlug' in record ||
      'chapterLesson' in record ||
      (meta !== null && typeof meta === 'object' && 'chapterSlug' in meta);
    for (const [key, child] of Object.entries(value)) {
      assert(key !== 'hi' && key !== 'promptHi', `${location}.${key}: non-neutral translation key`);
      assert(!isChapter || key !== 'lessonId', `${location}.${key}: ambiguous chapter ID`);
      walk(child, `${location}.${key}`, isChapter);
    }
  }
  walk(body, path);
}

export function contractCapture(name: string) {
  const responses: ContractResponse[] = [];
  const directory = resolve('.contract-responses');
  mkdirSync(directory, { recursive: true });
  const file = resolve(directory, `${name}.json`);
  writeFileSync(file, JSON.stringify({ complete: false, responses }));
  return {
    record<T>(path: string, body: T): T {
      assertResponseContract(body, path);
      responses.push({ path, body });
      return body;
    },
    finish() {
      if (process.exitCode) return;
      writeFileSync(file, JSON.stringify({ complete: true, responses }, null, 2));
    },
  };
}
