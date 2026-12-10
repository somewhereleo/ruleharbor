# ruleharbor for Python

> Previously published as `valira`. Install `ruleharbor` and update your imports to `ruleharbor`.
> The validation APIs and result formats are unchanged.

Compose input rules for requests, forms, and application data. The package supports Python 3.10 or later and has zero runtime dependencies.

Browse the [source code on GitHub](https://github.com/somewhereleo/ruleharbor) or report a bug in [GitHub Issues](https://github.com/somewhereleo/ruleharbor/issues).

```sh
python -m pip install ruleharbor
```

```python
from ruleharbor import Success, email, number, object_schema, optional, validate

signup = object_schema({
    "email": email(),
    "seats": optional(number(integer=True, coerce=True, min_value=1, max_value=20)),
})

result = validate(signup, {"email": "user@example.com", "seats": "2"})
if isinstance(result, Success):
    print(result.data)
else:
    print(result.issues)
```

Primitive rules cover strings, numbers, and booleans. Format rules cover common ASCII email addresses, absolute HTTP or HTTPS URLs without credentials, and international phone strings with a leading plus. These rules check format. Applications handle ownership and network access policy.

Object and array schemas validate nested dictionaries and lists. Objects drop unknown fields by default or can reject them. `optional()` permits a missing object field. Present values, including `None`, are still checked. Coercion is opt-in. `refine()` adds synchronous field or object predicates. Each issue has a path, code, and message, and built-in messages omit raw input values. Pass values after extracting them from requests or forms.

## Query strings and forms

```python
from urllib.parse import parse_qsl
from ruleharbor import array, number, object_schema, optional, string, validate_fields

search = object_schema({
    "page": optional(number(coerce=True, integer=True, min_value=1)),
    "tag": optional(array(string())),
})
pairs = parse_qsl("page=2&tag=red&tag=blue", max_num_fields=100)
result = validate_fields(
    search, pairs, repeated={"tag": "array"}, max_fields=100, max_issues=10,
)
```

Pass decoded field pairs that preserve repeated keys. Repeats are rejected by default. Fields can explicitly keep the first, last, or all values. The `array` policy returns a list even for a single value. Missing keys are checked by the schema. File objects and other non-text values are rejected. The default limit is 1,000 field entries, including repeat occurrences.

Apply request body and parser limits before calling the helper. On an extraction error, the schema is not run. Both `validate()` and `validate_fields()` accept `max_issues`. By default all issues are collected, and `truncated` is false. When a further issue is found after the limit, validation stops and `Failure.truncated` is true.

## Allowed values

Use `choice('draft', 'published')` to validate a case-sensitive string allowlist. An unlisted string produces a `choice` issue at its field path.

## Cross-field rules

```python
fields = object_schema({"method": choice("email", "sms"), "phone": optional(string())})
contact = required_when(fields, "phone", lambda value: value["method"] == "sms")
```

Use `check(schema, inspect)` for custom comparisons. The callback receives decoded data and an issue reporter, including when called by `validate_fields`. Call `add_issue(("field",), "A field error.")` to report a relative path. `group_issues(result.issues)` groups failures by JSON Pointer, such as `/items/0/name`. The root pointer is the empty string.

## Validate tagged objects

```python
from ruleharbor import discriminated_object, email, phone, validate_fields

contact = discriminated_object("type", {
    "email": {"address": email()},
    "sms": {"phone": phone()},
})
result = validate_fields(contact, [("type", "email"), ("address", "ada@example.com")])
```

Use the same schema with `validate` for JSON. The discriminator is a required, case-sensitive string retained in the validated data. Each branch accepts only its own fields. Missing or invalid tags report an issue on the discriminator, and fields from other branches report issues on their own paths. Shared fields can be included in each branch's shape.

## Validate PATCH requests

```python
from ruleharbor import Success, nullable, object_schema, patch_object, string, validate

editable = {"name": string(min_length=1), "note": nullable(string())}
patch = patch_object(editable)
complete = object_schema(editable)
result = validate(patch, {"note": None})

if isinstance(result, Success):
    proposed = validate(complete, {**current_record, **result.data})
    # Persist only after complete validation succeeds.
```

An empty object is a valid no-op. Unknown fields are rejected at their own paths. Use field schemas to permit explicit null, and include only editable fields. Nested objects and arrays are replacements and must satisfy their field schemas. Apply complete-schema constraints after merging the decoded patch.

## Normalize and validate asynchronously

Wrap a schema with `preprocess(schema, normalize)` to normalize submitted values before parsing. Use `validate_async` or `validate_fields_async` with an async callback that receives decoded data and a field issue reporter. The callback runs after local validation succeeds. Exceptions propagate so applications can distinguish upstream failures from bad data.

For PATCH, merge the decoded patch before running constraints over the complete schema. Use database constraints to enforce uniqueness during writes.

## Format API validation failures

Call `validation_error_body(result)` on a `Failure` to produce JSON with `error`, `issues`, and `truncated`. Issue paths are JSON Pointers, with the empty string representing the input root. The helper preserves the original validation codes and messages. Choose an HTTP status in the application, and handle upstream exceptions separately.

Run `examples/async_validation.py` with ruleharbor installed for a runnable example.

## Validate independent request sources

Create `RequestSchemas(params_schema, query_schema, body_schema)` and pass it to `validate_request` with `params`, `query`, and `body` keyword arguments. Pass decoded query pairs, for example `request.query_params.multi_items()` in FastAPI, to preserve repeated keys. A shared `max_issues` applies across sources, and errors retain their source path in `validation_error_body`.

## Development

Build with `python -m build` and verify distributions with `python -m twine check dist/*`. Install the wheel into a clean environment and run `python -m unittest discover -s tests` against the installed package.

## License

MIT
