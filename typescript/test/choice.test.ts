import assert from 'node:assert/strict';
import { test } from 'vitest';
import { choice, object, validate, validateFields } from '../src/index.js';

test('validates exact choices in query fields and reports the field path', () => {
  const schema = object({ status: choice(['draft', 'published']) });
  assert.deepEqual(validateFields(schema, new URLSearchParams('status=draft')),
    { ok: true, data: { status: 'draft' } });
  const rejected = validate(schema, { status: 'Draft' });
  assert.equal(rejected.ok, false);
  if (!rejected.ok) {
    assert.deepEqual(rejected.issues[0]?.path, ['status']);
    assert.equal(rejected.issues[0]?.code, 'choice');
  }
});
