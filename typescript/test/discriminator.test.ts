import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, discriminatedObject, groupIssues, object, string, validate, validateFields } from '../src/index.js';

const contact = discriminatedObject('type', {
  email: { address: string() },
  sms: { phone: string() },
});

test('selects a strict branch in form and nested JSON data', () => {
  assert.deepEqual(validateFields(contact, new URLSearchParams('type=email&address=user')),
    { ok: true, data: { type: 'email', address: 'user' } });
  const rejected = validate(object({ contacts: array(contact) }), {
    contacts: [{ type: 'sms', address: 'wrong branch' }, { type: 'unknown' }, {}],
  });
  assert.ok(!rejected.ok);
  assert.deepEqual([...groupIssues(rejected.issues)].map(([key, issues]) => [key, issues[0]?.code]), [
    ['/contacts/0/address', 'unknown_key'], ['/contacts/0/phone', 'required'],
    ['/contacts/1/type', 'choice'], ['/contacts/2/type', 'required'],
  ]);
});

test('does not read prototype fields or invoke discriminator accessors', () => {
  assert.ok(!validate(contact, { type: '__proto__' }).ok);
  const input = { get type() { throw new Error('Unexpected getter'); } };
  const result = validate(contact, input);
  assert.ok(!result.ok);
  assert.equal(result.issues[0]?.code, 'type');
  assert.throws(() => discriminatedObject('type', { sms: { type: string() } }));
});
