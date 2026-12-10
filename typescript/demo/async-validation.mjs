import { object, preprocess, string, validateFieldsAsync, validationErrorBody } from 'ruleharbor';

const schema = object({ name: preprocess(string({ minLength: 3 }), value =>
  typeof value === 'string' ? value.trim().toLowerCase() : value) });
const existing = new Set(['taken']);
const result = await validateFieldsAsync(schema, new URLSearchParams({ name: ' TAKEN ' }), async (data, issue) => {
  if (existing.has(data.name)) issue(['name'], 'Name is already in use.');
});
console.log(JSON.stringify(result.ok ? result.data : validationErrorBody(result)));
