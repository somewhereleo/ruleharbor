import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, check, groupIssues, object, optional, requiredWhen, string, validate, validateFields } from '../src/index.js';

test('reuses decoded form rules and keeps nested paths unambiguous', () => {
  const fields = object({ kind: string(), 'tax/id': optional(string()), confirm: optional(string()) });
  const conditional = requiredWhen(fields, 'tax/id', value => value.kind === 'business');
  const form = validateFields(conditional, new URLSearchParams('kind=business'));
  assert.ok(!form.ok);
  assert.equal(groupIssues(form.issues).get('/tax~1id')?.[0]?.code, 'required');

  const nested = validate(array(check(fields, (value, issue) => {
    if (value.kind !== value.confirm) issue(['confirm'], 'Confirmation must match.');
  })), [{ kind: 'business', confirm: 'personal' }]);
  assert.ok(!nested.ok);
  assert.equal(groupIssues(nested.issues).get('/0/confirm')?.[0]?.message, 'Confirmation must match.');
});
