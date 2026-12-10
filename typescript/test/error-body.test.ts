import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, object, string, validate, validationErrorBody } from '../src/index.js';

test('formats nested paths and bounded issues for JSON output', () => {
  const result = validate(array(object({ 'a/b~c': string() })), [{}, {}], { maxIssues: 1 });
  assert.ok(!result.ok);
  assert.deepEqual(validationErrorBody(result), {
    error: 'validation_failed',
    issues: [{ path: '/0/a~1b~0c', code: 'required', message: 'A value is required.' }],
    truncated: true,
  });
});
