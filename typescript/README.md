# ruleharbor

> Previously published as `valira`. Install `ruleharbor` and update your imports to `ruleharbor`.
> The validation APIs and result formats are unchanged.

Typed validation for request parameters, form values, and JSON inputs. The package has zero runtime dependencies and supports Node.js 20 or later.

Browse the [source code on GitHub](https://github.com/somewhereleo/ruleharbor) or report a bug in [GitHub Issues](https://github.com/somewhereleo/ruleharbor/issues).

## Install

```sh
npm install ruleharbor
```

## Validate input

```ts
import { email, number, object, optional, string, validate } from 'ruleharbor';

const signup = object({
  email: email(),
  name: string({ trim: true, minLength: 1, maxLength: 80 }),
  seats: optional(number({ coerce: true, integer: true, min: 1, max: 20 })),
});

const result = validate(signup, {
  email: 'user@example.com',
  name: ' Ada ',
  seats: '2',
});

if (result.ok) {
  console.log(result.data.seats); // 2
} else {
  console.log(result.issues);
}
```

A successful result contains the typed output. A failed result returns issues with `path`, `code`, and `message`. Paths use property names and array indices. An empty path identifies the root. Built-in diagnostics omit input values. Use codes and paths for localized messages.

## Rules

- `string()`, `number()`, and `boolean()` check types. Numeric input must be finite. Integer mode requires a safe integer. String bounds use JavaScript string length and apply after optional trimming.
- `email()` accepts common ASCII email syntax with a dotted domain. `url()` accepts absolute HTTP and HTTPS URLs without credentials. `phone()` checks an international number written with a leading plus and up to 15 digits. These checks verify format and leave address ownership, URL network policy, and country-specific numbering validation to the application.
- `object()` reads own data properties, omits unknown keys by default, and supports `{ unknownKeys: 'reject' }`. `array()` validates each item and allows up to 1,000 by default.
- Fields are required by default. `optional()` accepts missing values and `undefined`. Empty strings and `null` remain subject to the wrapped rule.
- `refine(schema, predicate, message)` adds a synchronous rule after base validation. Return `true` to accept the value. Keep custom messages free of sensitive input. Exceptions in application predicates propagate to the caller.
- Coercion is opt-in. Number coercion accepts plain decimal strings. Boolean coercion accepts only `"true"` and `"false"`.

## Query strings and forms

```ts
import { array, number, object, optional, string, validateFields } from 'ruleharbor';

const search = object({
  page: optional(number({ coerce: true, integer: true, min: 1 })),
  tag: optional(array(string())),
});

const params = new URLSearchParams('page=2&tag=red&tag=blue');
const result = validateFields(search, params, {
  repeated: { tag: 'array' },
  maxFields: 100,
  maxIssues: 10,
});
// { ok: true, data: { page: 2, tag: ['red', 'blue'] } }
```

`validateFields()` accepts decoded pairs such as `URLSearchParams` and the text entries of `FormData`. Pass the pair iterable before converting it to an object so repeated keys remain visible. Repeats are rejected by default. Set a per-field policy of `first`, `last`, or `array` to accept them. Array fields use an array even when a key appears once. Absent fields are still subject to the schema's required or optional rules.

The default entry limit is 1,000, counting every occurrence. File and other non-text entries are rejected. Extraction errors use the same issue structure as schema errors, and schema validation runs only after successful extraction. The helper expects values already decoded by the framework. Apply request body and parser limits before passing those values in.

Both `validate()` and `validateFields()` accept `maxIssues`. When a further issue is found after the limit, the result includes `truncated: true` and stops validation. The default is to collect all issues. Application errors thrown by custom rules still propagate.

Use `NodeNext` or `Bundler` resolution for package exports. Include `DOM.Iterable` if a custom TypeScript library configuration needs the Web pair iterators.

## Allowed values

Use `choice(['draft', 'published'])` to validate a case-sensitive string allowlist and infer the allowed string literals. An unlisted string produces a `choice` issue at its field path.

## Cross-field rules

```js
const fields = object({ method: choice(['email', 'sms']), phone: optional(string()) });
const contact = requiredWhen(fields, 'phone', value => value.method === 'sms');
```

Use `check(schema, (value, addIssue) => ...)` for custom comparisons. It runs after decoding, including when called by `validateFields`. Call `addIssue(['field'], 'A field error.')` to report a relative path. `groupIssues(result.issues)` groups failures by JSON Pointer, such as `/items/0/name`. The root pointer is the empty string.

## Validate tagged objects

```js
import { discriminatedObject, email, phone, validateFields } from 'ruleharbor';

const contact = discriminatedObject('type', {
  email: { address: email() },
  sms: { phone: phone() },
});
const result = validateFields(contact, new URLSearchParams('type=email&address=ada%40example.com'));
```

Use the same schema with `validate` for JSON. The discriminator is a required, case-sensitive string. It is included in the output, so TypeScript can narrow the result by the tag. Each branch accepts only its own fields. Missing or invalid tags report an issue on the discriminator, and fields from other branches report issues on their own paths. Shared fields can be included in each branch's shape.

## Validate PATCH requests

```js
import { nullable, object, patchObject, string, validate } from 'ruleharbor';

const editable = { name: string({ minLength: 1 }), note: nullable(string()) };
const patch = patchObject(editable);
const complete = object(editable);
const result = validate(patch, { note: null });

if (result.ok) {
  const proposed = validate(complete, { ...currentRecord, ...result.data });
  // Persist only after complete validation succeeds.
}
```

An empty object is a valid no-op. Unknown fields are rejected at their own paths. Use field schemas to allow explicit null, and use only editable fields in the patch shape. This is a shallow update: nested objects and arrays must satisfy their full field schemas. Wrap the complete schema with `check` to enforce cross-field rules after merging.

## Normalize and validate asynchronously

Use `preprocess(schema, normalize)` to normalize submitted data before local checks. Call `validateAsync(schema, input, inspect)` for JSON or `validateFieldsAsync(schema, entries, inspect)` for forms. The async callback only receives successfully decoded data and may report issues with field paths. Thrown errors propagate to the caller so it can distinguish a service outage from invalid data.

For PATCH, merge the decoded patch with the current record before async validation of the complete schema. Back external uniqueness checks with a database constraint for concurrent writes.

## Format API validation failures

On a failed validation, call `validationErrorBody(result)` to produce a JSON body with `error`, `issues`, and `truncated`. Issues include the existing code and message, and paths use JSON Pointer. An empty pointer identifies the input root. The helper works with failures from JSON, form, or asynchronous validation. Applications choose the HTTP status and handle exceptions from upstream services separately.

Run `demo/async-validation.mjs` in a consumer project for a runnable example.

## Validate independent request sources

Call `validateRequest({ params, query, body }, { params: routeParams, query: searchParams, body: decodedBody })` with one schema for each source. Use decoded query pairs to preserve repeated keys. The existing `repeated`, `maxFields`, and `maxIssues` options apply, with one issue budget across all sources. Errors are prefixed with the source path and can be formatted with `validationErrorBody`.

## Development

```sh
npm ci
npm run verify
npm run verify:pack
```

## License

[MIT](LICENSE)
