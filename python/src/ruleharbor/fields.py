"""Validate decoded form and query field pairs."""

from collections.abc import Awaitable, Callable, Iterable, Mapping
from typing import Literal, TypeVar

from .schema import AddIssue, _check_async_result, Failure, Issue, Path, Schema, Success, _INVALID, _Invalid, _issue, _run_validation

T = TypeVar("T")
RepeatedFieldPolicy = Literal["reject", "first", "last", "array"]


def validate_fields(
    schema: Schema[T],
    entries: Iterable[tuple[str, object]],
    *,
    repeated: Mapping[str, RepeatedFieldPolicy] | None = None,
    max_fields: int = 1000,
    max_issues: int | None = None,
) -> Success[T] | Failure:
    """Validate text field pairs without discarding repeated values."""
    return _run_validation(lambda issues: _parse_fields(
        schema, entries, (), issues, repeated=repeated, max_fields=max_fields,
    ), max_issues)


def _parse_fields(
    schema: Schema[T], entries: Iterable[tuple[str, object]], path: Path, issues: list[Issue], *,
    repeated: Mapping[str, RepeatedFieldPolicy] | None, max_fields: int,
) -> T | _Invalid:
    if type(max_fields) is not int or not 0 <= max_fields <= 2**53 - 1:
        raise ValueError("max_fields must be a nonnegative safe integer.")
    policies = dict(repeated or {})
    if any(policy not in ("reject", "first", "last", "array") for policy in policies.values()):
        raise ValueError("Invalid repeated field policy.")

    start = len(issues)
    fields: dict[str, str | list[str]] = {}
    duplicates: set[str] = set()
    for count, entry in enumerate(entries, 1):
        if count > max_fields:
            return _issue(issues, path, "max", f"Expected at most {max_fields} field entries.")
        if not isinstance(entry, (tuple, list)) or len(entry) != 2 or (
            not isinstance(entry[0], str) or not isinstance(entry[1], str)
        ):
            _issue(issues, path, "type", "Expected a field name and text value.")
            continue
        key, value = entry[0], entry[1]
        policy = policies.get(key, "reject")
        previous = fields.get(key)
        if policy == "array":
            if isinstance(previous, list):
                previous.append(value)
            else:
                fields[key] = [value]
        elif previous is None or policy == "last":
            fields[key] = value
        elif policy == "reject" and key not in duplicates:
            duplicates.add(key)
            _issue(issues, path, "duplicate_field", "A field was submitted more than once.")

    return _INVALID if len(issues) != start else schema._read(fields, path, issues)


async def validate_fields_async(
    schema: Schema[T], entries: Iterable[tuple[str, object]],
    inspect: Callable[[T, AddIssue], Awaitable[None]], *,
    repeated: Mapping[str, RepeatedFieldPolicy] | None = None,
    max_fields: int = 1000, max_issues: int | None = None,
) -> Success[T] | Failure:
    result = validate_fields(schema, entries, repeated=repeated, max_fields=max_fields, max_issues=max_issues)
    return await _check_async_result(result, inspect, max_issues)
