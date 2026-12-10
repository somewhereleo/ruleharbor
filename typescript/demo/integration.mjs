import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { array, check, choice, discriminatedObject, email, nullable, number, object, optional, patchObject, phone, string, validate, validateFields } from 'ruleharbor';

const require = createRequire(import.meta.url);
assert.equal(typeof require('ruleharbor').validate, 'function');

const search = object({
  page: optional(number({ coerce: true, integer: true, min: 1, max: 100 })),
  tag: optional(array(string())),
  status: optional(choice(['draft', 'published'])),
});
const contact = object({ name: string({ trim: true, minLength: 1 }), email: email(), phone: optional(phone()) });

const delivery = discriminatedObject('method', {
  email: { address: email() },
  sms: { phone: phone() },
});

const scheduleFields = { start: number(), end: number(), note: nullable(string()) };
const schedulePatch = patchObject(scheduleFields);
const schedule = check(object(scheduleFields), (value, issue) => {
  if (value.end < value.start) issue(['end'], 'End must follow start.');
});
let savedSchedule = { start: 2, end: 7, note: 'Example' };

const server = createServer(async (request, response) => {
  try {
    const address = new URL(request.url, 'http://localhost');
    let result;
    if (request.method === 'GET' && address.pathname === '/search') {
      result = validateFields(search, address.searchParams, { repeated: { tag: 'array' } });
    } else if (request.method === 'PATCH' && address.pathname === '/schedule') {
      let body = '';
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 4096) {
          response.writeHead(413).end();
          return;
        }
      }
      const changes = validate(schedulePatch, JSON.parse(body));
      result = changes.ok ? validate(schedule, { ...savedSchedule, ...changes.data }) : changes;
      if (result.ok) savedSchedule = result.data;
    } else if (request.method === 'POST' && ['/contact', '/delivery'].includes(address.pathname)) {
      let size = 0;
      const chunks = [];
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 4096) {
          response.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const body = Buffer.concat(chunks).toString();
      if (address.pathname === '/delivery') {
        result = request.headers['content-type'] === 'application/json'
          ? validate(delivery, JSON.parse(body))
          : validateFields(delivery, new URLSearchParams(body));
      } else {
        result = validateFields(contact, new URLSearchParams(body), { maxIssues: 2 });
      }
    } else {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(result.ok ? 200 : 400, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(result));
  } catch {
    response.writeHead(500).end();
  }
}).listen(0, '127.0.0.1');

try {
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const query = await fetch(base + '/search?page=2');
  assert.deepEqual(await query.json(), { ok: true, data: { page: 2 } });
  const allowed = await fetch(base + '/search?status=published');
  assert.deepEqual((await allowed.json()).data, { status: 'published' });
  const invalidChoice = await fetch(base + '/search?status=Published');
  assert.equal(invalidChoice.status, 400);
  const issue = (await invalidChoice.json()).issues[0];
  assert.deepEqual([issue.path, issue.code], [['status'], 'choice']);
  const duplicate = await fetch(base + '/search?page=2&page=3');
  assert.equal(duplicate.status, 400);
  assert.equal((await duplicate.json()).issues[0].code, 'duplicate_field');
  const multi = await fetch(base + '/search?tag=red&tag=blue');
  assert.deepEqual((await multi.json()).data, { tag: ['red', 'blue'] });
  const good = await fetch(base + '/contact', {
    method: 'POST', body: new URLSearchParams({ name: ' Ada ', email: 'ada@example.com', phone: '+12025550134' }),
  });
  assert.equal(good.status, 200);
  assert.deepEqual(await good.json(), {
    ok: true, data: { name: 'Ada', email: 'ada@example.com', phone: '+12025550134' },
  });
  const bad = await fetch(base + '/contact', {
    method: 'POST', body: new URLSearchParams({ email: 'private raw value', phone: 'not a number' }),
  });
  assert.equal(bad.status, 400);
  const body = await bad.json();
  assert.deepEqual(body.issues.map(issue => [issue.path, issue.code]), [
    [['name'], 'required'], [['email'], 'format'],
  ]);
  assert.equal(body.truncated, true);
  assert.ok(!JSON.stringify(body).includes('private raw value'));
  const deliveryForm = await fetch(base + '/delivery', {
    method: 'POST', body: new URLSearchParams({ method: 'email', address: 'ada@example.com' }),
  });
  assert.deepEqual(await deliveryForm.json(), { ok: true, data: { method: 'email', address: 'ada@example.com' } });
  const deliveryJson = await fetch(base + '/delivery', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ method: 'sms', address: 'ada@example.com' }),
  });
  assert.equal(deliveryJson.status, 400);
  assert.deepEqual((await deliveryJson.json()).issues.map(issue => [issue.path, issue.code]), [
    [['address'], 'unknown_key'], [['phone'], 'required'],
  ]);
  const patch = body => fetch(base + '/schedule', {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  assert.deepEqual((await (await patch({ end: 9 })).json()).data, { start: 2, end: 9, note: 'Example' });
  assert.deepEqual((await (await patch({})).json()).data, { start: 2, end: 9, note: 'Example' });
  assert.deepEqual((await (await patch({ note: null })).json()).data, { start: 2, end: 9, note: null });
  for (const [body, path, code] of [
    [{ internal: true }, 'internal', 'unknown_key'], [{ end: null }, 'end', 'type'], [{ end: 1 }, 'end', 'custom'],
  ]) {
    const response = await patch(body);
    assert.equal(response.status, 400);
    const [error] = (await response.json()).issues;
    assert.deepEqual([error.path, error.code], [[path], code]);
  }
  assert.deepEqual((await (await patch({})).json()).data, { start: 2, end: 9, note: null });
  console.log('Node HTTP integration passed for query parameters, forms, and invalid input.');
} finally {
  await new Promise(resolve => server.close(resolve));
}
