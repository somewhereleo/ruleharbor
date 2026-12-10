import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, number, object, string, validateRequest, validationErrorBody } from '../src/index.js';

test('keeps independent inputs, shared issue limits, and repeated query fields', () => {
  const schema = { params: object({ id: string() }), query: object({ id: array(string()) }), body: object({ id: number() }) };
  const data = { params: { id: 'route' }, query: new URLSearchParams('id=first&id=second'), body: { id: 4 } };
  assert.deepEqual(validateRequest(schema, data, { repeated: { id: 'array' } }), {
    ok: true, data: { params: { id: 'route' }, query: { id: ['first', 'second'] }, body: { id: 4 } },
  });
  const result = validateRequest(schema, { ...data, params: {}, body: {} }, { maxIssues: 2 });
  assert.ok(!result.ok);
  assert.deepEqual(validationErrorBody(result).issues.map(issue => issue.path), ['/params/id', '/query']);
  assert.equal(result.truncated, true);
  const bodyAndParams = validateRequest(schema, { ...data, params: {}, body: {} }, { repeated: { id: 'array' } });
  assert.ok(!bodyAndParams.ok);
  assert.deepEqual(validationErrorBody(bodyAndParams).issues.map(issue => issue.path), ['/params/id', '/body/id']);
});
