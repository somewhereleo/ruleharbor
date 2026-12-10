import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, boolean, email, number, object, optional, phone, refine, string, url, validate } from '../src/index.js';

test('validates and transforms known fields without mutating input', () => {
  const target = object({
    name: string({ trim: true, minLength: 1 }),
    count: number({ coerce: true, integer: true, min: 1 }),
    active: optional(boolean({ coerce: true })),
  });
  const input = { name: ' Ada ', count: '2', active: 'false', extra: 'secret' };
  assert.deepEqual(validate(target, input), { ok: true, data: { name: 'Ada', count: 2, active: false } });
  assert.equal(input.name, ' Ada ');
  assert.deepEqual(validate(target, { name: 'Ada', count: 2 }), { ok: true, data: { name: 'Ada', count: 2 } });
});

test('reports nested paths and codes without echoing input values', () => {
  const target = object({ contacts: array(object({ email: email(), phone: phone() })) });
  const result = validate(target, { contacts: [{ email: 'private value', phone: '+12025550134' }, {}] });
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(result.issues.map(({ path, code }) => [path, code]), [
      [['contacts', 0, 'email'], 'format'],
      [['contacts', 1, 'email'], 'required'],
      [['contacts', 1, 'phone'], 'required'],
    ]);
    assert.ok(!JSON.stringify(result.issues).includes('private value'));
  }
});

test('recognizes supported email, URL, and phone formats', () => {
  assert.equal(validate(email(), 'ada+dev@example.com').ok, true);
  assert.equal(validate(email(), 'ada..dev@example.com').ok, false);
  assert.equal(validate(email(), 'ada@example').ok, false);
  assert.equal(validate(url(), 'https://example.com/path?q=1').ok, true);
  for (const value of ['https://user:pass@example.com', 'https:/example.com', 'https:////example.com',
    'https://example.com/a b', 'mailto:ada@example.com']) {
    assert.equal(validate(url(), value).ok, false);
  }
  assert.equal(validate(phone(), '+12025550134').ok, true);
  assert.equal(validate(phone(), '202-555-0134').ok, false);
});

test('keeps coercion explicit and rejects unsafe integers', () => {
  assert.equal(validate(number(), '2').ok, false);
  for (const value of ['0x10', '', '   ', '2e1', 'Infinity', true]) {
    assert.equal(validate(number({ coerce: true }), value).ok, false);
  }
  assert.equal(validate(number({ integer: true, coerce: true }), '9007199254740993').ok, false);
  assert.deepEqual(validate(boolean({ coerce: true }), 'false'), { ok: true, data: false });
  assert.equal(validate(boolean({ coerce: true }), 'on').ok, false);
});

test('rejects unknown fields without reflecting their names and never invokes getters', () => {
  const target = object({ email: email() }, { unknownKeys: 'reject' });
  const input = { get email() { throw new Error('Getter must not run.'); }, 'private name': 1 };
  const result = validate(target, input);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.deepEqual(result.issues.map(issue => issue.code), ['unknown_key', 'type']);
    assert.ok(!JSON.stringify(result.issues).includes('private name'));
  }
  assert.equal(validate(target, Object.create({ email: 'user@example.com' })).ok, false);
});

test('strips prototype-like fields unless explicitly configured as own data', () => {
  const input = JSON.parse('{"__proto__":{"injected":true},"name":"Ada"}');
  const result = validate(object({ name: string() }), input);
  assert.deepEqual(result, { ok: true, data: { name: 'Ada' } });
  assert.equal(Object.hasOwn(Object.prototype, 'injected'), false);
});

test('applies custom field and object rules after base validation', () => {
  const target = refine(object({
    start: number(),
    end: refine(optional(number()), value => value >= 0),
  }), value => value.end === undefined || value.end >= value.start, 'End must follow start.');
  assert.deepEqual(validate(target, { start: 0 }), { ok: true, data: { start: 0 } });
  assert.equal(validate(target, { start: 0, end: -1 }).ok, false);
  assert.deepEqual(validate(target, { start: 4, end: 3 }), {
    ok: false, issues: [{ path: [], code: 'custom', message: 'End must follow start.' }],
  });
});

test('bounds array traversal and rejects sparse arrays', () => {
  assert.equal(validate(array(number(), { maxLength: 1 }), [1, 2]).ok, false);
  assert.equal(validate(array(optional(number())), Array(1)).ok, false);
  assert.throws(() => string({ minLength: 3, maxLength: 2 }), RangeError);
});
