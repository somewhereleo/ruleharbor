import assert from 'node:assert/strict';
import { test } from 'vitest';
import { array, number, object, optional, refine, string, validate, validateFields } from '../src/index.js';

test('rejects repeated query values by default without including raw field names', () => {
  const result = validateFields(object({ page: optional(number({ coerce: true })) }),
    new URLSearchParams('private=first&private=second&private=third'));
  assert.deepEqual(result, {
    ok: false, issues: [{ path: [], code: 'duplicate_field', message: 'A field was submitted more than once.' }],
  });
});

test('honors field policies and wraps even a single array value', () => {
  const target = object({ first: string(), last: string(), tags: array(string()) });
  const entries = (): URLSearchParams => new URLSearchParams('first=a&first=b&last=x&last=y&tags=blue');
  const options = { repeated: { first: 'first', last: 'last', tags: 'array' } } as const;
  assert.deepEqual(validateFields(target, entries(), options), {
    ok: true, data: { first: 'a', last: 'y', tags: ['blue'] },
  });
  const many = entries();
  many.append('tags', 'green');
  assert.deepEqual(validateFields(target, many, options), {
    ok: true, data: { first: 'a', last: 'y', tags: ['blue', 'green'] },
  });
});

test('validates FormData text entries and rejects file entries', () => {
  const data = new FormData();
  data.append('page', '2');
  const target = object({ page: number({ coerce: true }) });
  assert.deepEqual(validateFields(target, data), { ok: true, data: { page: 2 } });
  data.append('upload', new Blob(['private content']), 'private.txt');
  const result = validateFields(target, data);
  assert.equal(result.ok, false);
  if (!result.ok) assert.deepEqual(result.issues.map(issue => [issue.path, issue.code]), [[[], 'type']]);
  assert.doesNotMatch(JSON.stringify(result), /private/);
});

test('limits entries and closes the iterator', () => {
  let inspected = 0;
  let closed = false;
  function* fields() {
    try { while (true) yield ['page', String(++inspected)] as const; }
    finally { closed = true; }
  }
  const result = validateFields(object({ page: optional(string()) }), fields(),
    { repeated: { page: 'last' }, maxFields: 2 });
  assert.equal(inspected, 3);
  assert.equal(closed, true);
  assert.equal(result.ok ? undefined : result.issues[0]?.code, 'max');
});

test('limits issues across nested schemas and distinguishes complete reports', () => {
  const target = object({ data: array(number()) });
  const exact = validate(target, { data: ['a'] }, { maxIssues: 1 });
  assert.equal(exact.ok, false);
  if (!exact.ok) assert.equal(exact.truncated, undefined);
  const limited = validate(target, { data: ['a', 'b', 'c'] }, { maxIssues: 1 });
  assert.equal(limited.ok, false);
  if (!limited.ok) {
    assert.equal(limited.truncated, true);
    assert.deepEqual(limited.issues[0]?.path, ['data', 0]);
  }

  const fields = validateFields(target, new URLSearchParams('a=x&a=y&b=x&b=y'), { maxIssues: 1 });
  assert.equal(!fields.ok && fields.truncated, true);
  assert.throws(() => validate(target, {}, { maxIssues: 0 }), RangeError);
  assert.throws(() => validate(refine(string(), () => { throw new Error('Application error'); }),
    'a', { maxIssues: 1 }), /Application error/);
});
