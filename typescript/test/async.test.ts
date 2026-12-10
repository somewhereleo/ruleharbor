import assert from 'node:assert/strict';
import { test } from 'vitest';
import { object, preprocess, string, validateAsync, validateFieldsAsync } from '../src/index.js';

test('async validation runs after normalization and propagates service errors', async () => {
  const schema = object({ name: preprocess(string({ minLength: 2 }), value =>
    typeof value === 'string' ? value.trim().toLowerCase() : value) });
  let calls = 0;
  const inspect = async (value: { name: string }, add: (path: string[], message: string) => void) => {
    calls++;
    if (value.name === 'taken') { add(['name'], 'Name is taken.'); add(['name'], 'Choose a different name.'); }
  };
  assert.ok(!(await validateAsync(schema, { name: '' }, inspect)).ok);
  assert.equal(calls, 0);
  const result = await validateFieldsAsync(schema, new URLSearchParams({ name: ' TAKEN ' }), inspect, { maxIssues: 1 });
  assert.ok(!result.ok);
  assert.equal(result.truncated, true);
  assert.deepEqual(result.issues[0]?.path, ['name']);
  await assert.rejects(validateAsync(schema, { name: 'ready' }, async () => {
    throw new Error('Service unavailable');
  }), /Service unavailable/);
});
