import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertResponseContract, type ContractResponse } from './contractResponses.js';

for (const key of ['hi', 'promptHi', 'lessonId']) {
  assert.throws(() =>
    assertResponseContract({ nested: [{ [key]: 'forbidden' }] }, '/chapters/test'),
  );
}
assertResponseContract({ lang: 'hi', hint: { native: 'नमस्ते' } }, '/chapters/test');
assert.throws(() =>
  assertResponseContract({ lesson: { chapterSlug: 'cafe', lessonId: 'old' } }, '/attempts/test'),
);
let count = 0;
const names = process.argv.slice(2);
for (const name of names.length ? names : ['flow', 'path', 'review']) {
  assert(['flow', 'path', 'review'].includes(name), `Unknown response capture: ${name}`);
  const capture = JSON.parse(readFileSync(`.contract-responses/${name}.json`, 'utf8')) as {
    complete: boolean;
    responses: ContractResponse[];
  };
  assert(capture.complete && capture.responses.length, `Run the successful ${name} check first`);
  for (const { path, body } of capture.responses) assertResponseContract(body, path);
  count += capture.responses.length;
}
console.log(
  `Contract passed: ${count} flow/path/review JSON responses; forbidden-key probes rejected.`,
);
