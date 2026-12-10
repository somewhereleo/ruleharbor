import assert from 'node:assert/strict';
import { test } from 'vitest';
import { check, groupIssues, nullable, number, object, optional, patchObject, string, validate } from '../src/index.js';

const shape = { start: number(), end: number(), note: nullable(string()) };
const patch = patchObject(shape);
const full = check(object(shape), (value, report) => {
  if (value.end < value.start) report(['end'], 'End must follow start.');
});

test('validates only submitted fields and checks complete rules after merge', () => {
  const result = validate(patch, { note: null, end: 4 });
  assert.ok(result.ok);
  assert.deepEqual(result.data, { note: null, end: 4 });
  assert.deepEqual(validate(patch, {}), { ok: true, data: {} });
  const merged = validate(full, { start: 5, ...result.data });
  assert.ok(!merged.ok);
  assert.equal(groupIssues(merged.issues).get('/end')?.[0]?.code, 'custom');
});

test('rejects unknown fields, invalid values, and incomplete nested replacements', () => {
  const result = validate(patchObject({ count: number(), nested: object({ value: string() }) }),
    { extra: true, count: null, nested: {} });
  assert.ok(!result.ok);
  assert.deepEqual([...groupIssues(result.issues)].map(([path, issues]) => [path, issues[0]?.code]), [
    ['/extra', 'unknown_key'], ['/count', 'type'], ['/nested/value', 'required'],
  ]);
  assert.deepEqual(validate(object({ note: nullable(optional(string())) }), {}), { ok: true, data: {} });
});
