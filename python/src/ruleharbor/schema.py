"""Schema rules and structured validation results."""

from __future__ import annotations

from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import dataclass
from ipaddress import IPv6Address
from math import isfinite
import re
from typing import Generic, Literal, Protocol, TypedDict, TypeVar, cast
from urllib.parse import urlsplit

T = TypeVar("T")
T_co = TypeVar("T_co", covariant=True)
Path = tuple[str | int, ...]
_MISSING = object()
_LOCAL = re.compile(r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*",
                    re.IGNORECASE | re.ASCII)
_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?", re.IGNORECASE | re.ASCII)


class _Invalid:
    pass


_INVALID = _Invalid()


@dataclass(frozen=True)
class Issue:
    path: Path
    code: str
    message: str


@dataclass(frozen=True)
class Success(Generic[T]):
    data: T
    ok = True


@dataclass(frozen=True)
class Failure:
    issues: tuple[Issue, ...]
    truncated: bool = False
    ok = False


@dataclass(frozen=True)
class Schema(Generic[T_co]):
    _read: Callable[[object, Path, list[Issue]], T_co | _Invalid]
    _optional: bool = False


def _issue(issues: list[Issue], path: Path, code: str, message: str) -> _Invalid:
    issues.append(Issue(path, code, message))
    return _INVALID


def _required(parser: Callable[[object, Path, list[Issue]], T | _Invalid]) -> Schema[T]:
    def read(value: object, path: Path, issues: list[Issue]) -> T | _Invalid:
        if value is _MISSING:
            return _issue(issues, path, "required", "A value is required.")
        return parser(value, path, issues)
    return Schema(read)


class _IssueLimitReached(Exception):
    pass


class _BoundedIssues(list[Issue]):
    def __init__(self, limit: int):
        super().__init__()
        self._limit = limit

    def append(self, issue: Issue) -> None:
        if len(self) >= self._limit:
            raise _IssueLimitReached()
        super().append(issue)


def _run_validation(
    inspect: Callable[[list[Issue]], T | _Invalid], max_issues: int | None,
) -> Success[T] | Failure:
    issues: list[Issue]
    if max_issues is None:
        issues = []
    else:
        if type(max_issues) is not int or not 1 <= max_issues <= 2**53 - 1:
            raise ValueError("max_issues must be a positive safe integer.")
        issues = _BoundedIssues(max_issues)
    try:
        data = inspect(issues)
    except _IssueLimitReached:
        return Failure(tuple(issues), truncated=True)
    return Failure(tuple(issues)) if isinstance(data, _Invalid) else Success(data)


def validate(schema: Schema[T], value: object, *, max_issues: int | None = None) -> Success[T] | Failure:
    return _run_validation(lambda issues: schema._read(value, (), issues), max_issues)


def optional(schema: Schema[T]) -> Schema[T]:
    """Allow a missing object field."""
    return Schema(schema._read, _optional=True)


def nullable(schema: Schema[T]) -> Schema[T | None]:
    """Accept explicit null as well as the values the schema already accepts."""
    def read(value: object, path: Path, issues: list[Issue]) -> T | None | _Invalid:
        return None if value is None else schema._read(value, path, issues)
    return Schema(read, _optional=schema._optional)


def refine(schema: Schema[T], predicate: Callable[[T], bool],
           message: str = "The value does not satisfy the rule.") -> Schema[T]:
    def read(value: object, path: Path, issues: list[Issue]) -> T | _Invalid:
        result = schema._read(value, path, issues)
        if isinstance(result, _Invalid) or predicate(result) is True:
            return result
        return _issue(issues, path, "custom", message)
    return Schema(read, _optional=schema._optional)


def _bounds(minimum: int, maximum: int | None) -> None:
    if type(minimum) is not int or minimum < 0 or (
        maximum is not None and (type(maximum) is not int or maximum < minimum)
    ):
        raise ValueError("Length limits must be nonnegative integers in ascending order.")


def _check_length(length: int, minimum: int, maximum: int | None, unit: str,
                  path: Path, issues: list[Issue]) -> _Invalid | None:
    if length < minimum:
        return _issue(issues, path, "min", f"Expected at least {minimum} {unit}.")
    if maximum is not None and length > maximum:
        return _issue(issues, path, "max", f"Expected at most {maximum} {unit}.")
    return None


def string(*, trim: bool = False, min_length: int = 0, max_length: int | None = None) -> Schema[str]:
    _bounds(min_length, max_length)

    def read(value: object, path: Path, issues: list[Issue]) -> str | _Invalid:
        if not isinstance(value, str):
            return _issue(issues, path, "type", "Expected a string.")
        result = value.strip() if trim else value
        return _check_length(len(result), min_length, max_length, "characters", path, issues) or result
    return _required(read)


def _finite_number(value: object) -> bool:
    return type(value) is int or (type(value) is float and isfinite(value))


def number(*, min_value: int | float | None = None, max_value: int | float | None = None,
           integer: bool = False, coerce: bool = False) -> Schema[int | float]:
    if (min_value is not None and not _finite_number(min_value)) or (
        max_value is not None and not _finite_number(max_value)
    ) or (min_value is not None and max_value is not None and min_value > max_value):
        raise ValueError("Number limits must be finite and in ascending order.")

    def read(value: object, path: Path, issues: list[Issue]) -> int | float | _Invalid:
        if coerce and isinstance(value, str) and re.fullmatch(r"-?[0-9]+(?:\.[0-9]+)?", value):
            try:
                value = float(value) if "." in value else int(value)
            except ValueError:
                return _issue(issues, path, "format", "The decimal number is too large.")
        if not _finite_number(value):
            return _issue(issues, path, "type", "Expected a finite number.")
        numeric = cast(int | float, value)
        if integer:
            if isinstance(numeric, float) and not numeric.is_integer():
                return _issue(issues, path, "format", "Expected an integer.")
            numeric = int(numeric)
        if min_value is not None and numeric < min_value:
            return _issue(issues, path, "min", f"Expected a number of at least {min_value}.")
        if max_value is not None and numeric > max_value:
            return _issue(issues, path, "max", f"Expected a number of at most {max_value}.")
        return numeric
    return _required(read)


def boolean(*, coerce: bool = False) -> Schema[bool]:
    def read(value: object, path: Path, issues: list[Issue]) -> bool | _Invalid:
        if isinstance(value, bool):
            return value
        if coerce and isinstance(value, str) and value in {"true", "false"}:
            return value == "true"
        return _issue(issues, path, "type", "Expected a boolean.")
    return _required(read)


def _format(check: Callable[[str], bool], message: str) -> Schema[str]:
    def read(value: object, path: Path, issues: list[Issue]) -> str | _Invalid:
        if not isinstance(value, str):
            return _issue(issues, path, "type", "Expected a string.")
        return value if check(value) else _issue(issues, path, "format", message)
    return _required(read)


def email() -> Schema[str]:
    def check(value: str) -> bool:
        if len(value) > 254:
            return False
        local, _, domain = value.partition("@")
        return bool(len(local) <= 64 and _LOCAL.fullmatch(local) and "." in domain and all(
            _LABEL.fullmatch(label) for label in domain.split(".")
        ))
    return _format(check, "Expected an email address.")


def url() -> Schema[str]:
    def check(value: str) -> bool:
        if not re.match(r"^https?://[^/]", value, re.IGNORECASE) or any(
            ch.isspace() or ch == "\\" or ord(ch) <= 31 or ord(ch) == 127 for ch in value
        ):
            return False
        try:
            parsed = urlsplit(value)
            host = parsed.hostname
            if not host or parsed.username is not None or parsed.password is not None or parsed.port == 0:
                return False
            if ":" in host:
                IPv6Address(host)
                return True
            labels = host.removesuffix(".").encode("idna").decode("ascii").split(".")
            return all(_LABEL.fullmatch(label) is not None for label in labels)
        except (ValueError, UnicodeError):
            return False
    return _format(check, "Expected an absolute HTTP or HTTPS URL without credentials.")


def phone() -> Schema[str]:
    return _format(lambda value: re.fullmatch(r"\+[1-9][0-9]{1,14}", value) is not None,
                   "Expected an international phone number starting with +.")


def object_schema(shape: Mapping[str, Schema[object]], *,
                  unknown_keys: str = "strip") -> Schema[dict[str, object]]:
    return _object_schema(shape, unknown_keys)


def patch_object(shape: Mapping[str, Schema[object]]) -> Schema[dict[str, object]]:
    """Validate submitted properties and reject unknown update fields."""
    return _object_schema(shape, "reject", locate_unknown=True, patch=True)


def _object_schema(shape: Mapping[str, Schema[object]], unknown_keys: str,
                   *, locate_unknown: bool = False, patch: bool = False) -> Schema[dict[str, object]]:
    if unknown_keys not in {"strip", "reject"}:
        raise ValueError("Invalid unknown key policy.")
    fields = dict(shape)
    if any(not isinstance(key, str) or not isinstance(rule, Schema) for key, rule in fields.items()):
        raise ValueError("Object fields require string keys and schemas.")

    def read(value: object, path: Path, issues: list[Issue]) -> dict[str, object] | _Invalid:
        if type(value) is not dict:
            return _issue(issues, path, "type", "Expected a dictionary.")
        start = len(issues)
        if unknown_keys == "reject":
            if locate_unknown:
                for key in value:
                    if key not in fields:
                        target = (*path, key) if isinstance(key, str) else path
                        _issue(issues, target, "unknown_key", "The object contains an unrecognized field.")
            elif any(key not in fields for key in value):
                _issue(issues, path, "unknown_key", "The object contains unrecognized fields.")
        result: dict[str, object] = {}
        for key, rule in fields.items():
            item = value.get(key, _MISSING)
            if item is _MISSING and (patch or rule._optional):
                continue
            parsed = rule._read(item, (*path, key), issues)
            if not isinstance(parsed, _Invalid):
                result[key] = parsed
        return _INVALID if len(issues) != start else result
    return _required(read)


def array(item: Schema[T], *, min_length: int = 0, max_length: int = 1000) -> Schema[list[T]]:
    _bounds(min_length, max_length)

    def read(value: object, path: Path, issues: list[Issue]) -> list[T] | _Invalid:
        if type(value) is not list:
            return _issue(issues, path, "type", "Expected a list.")
        error = _check_length(len(value), min_length, max_length, "items", path, issues)
        if error:
            return error
        start = len(issues)
        output: list[T] = []
        for index, entry in enumerate(value):
            parsed = item._read(entry, (*path, index), issues)
            if not isinstance(parsed, _Invalid):
                output.append(parsed)
        return _INVALID if len(issues) != start else output
    return _required(read)


def choice(*values: str) -> Schema[str]:
    """Validate an exact string from a nonempty set."""
    if not values or any(not isinstance(value, str) for value in values):
        raise ValueError("Expected at least one string.")
    allowed = frozenset(values)

    def read(value: object, path: Path, issues: list[Issue]) -> str | _Invalid:
        if not isinstance(value, str):
            return _issue(issues, path, "type", "Expected a string.")
        if value not in allowed:
            return _issue(issues, path, "choice", "Expected one of the allowed values.")
        return value

    return _required(read)


class AddIssue(Protocol):
    def __call__(self, path: Path, message: str, code: Literal["custom", "required"] = "custom", /) -> None: ...


def check(schema: Schema[T], inspect: Callable[[T, AddIssue], None]) -> Schema[T]:
    """Report relative field issues after the base schema succeeds."""
    def read(value: object, path: Path, issues: list[Issue]) -> T | _Invalid:
        result = schema._read(value, path, issues)
        if isinstance(result, _Invalid):
            return result

        def add(relative: Path, message: str, code: Literal["custom", "required"] = "custom") -> None:
            _issue(issues, (*path, *relative), code, message)

        start = len(issues)
        inspect(result, add)
        return result if len(issues) == start else _INVALID
    return Schema(read, _optional=schema._optional)


M = TypeVar("M", bound=Mapping[str, object])


def required_when(schema: Schema[M], field: str, condition: Callable[[M], bool],
                  message: str = "A value is required.") -> Schema[M]:
    """Require a field when a predicate over decoded data succeeds."""
    def inspect(value: M, add: AddIssue) -> None:
        if condition(value) and field not in value:
            add((field,), message, "required")
    return check(schema, inspect)


def _issue_pointer(path: Path) -> str:
    return "".join("/" + str(part).replace("~", "~0").replace("/", "~1") for part in path)


def group_issues(issues: Iterable[Issue]) -> dict[str, list[Issue]]:
    """Group issues by JSON Pointer, including the empty pointer for root issues."""
    grouped: dict[str, list[Issue]] = {}
    for issue in issues:
        pointer = _issue_pointer(issue.path)
        grouped.setdefault(pointer, []).append(issue)
    return grouped


def discriminated_object(
    discriminator: str, branches: Mapping[str, Mapping[str, Schema[object]]],
) -> Schema[dict[str, object]]:
    """Select a strict object schema using a required string field."""
    if not isinstance(discriminator, str) or not discriminator or not isinstance(branches, Mapping) or not branches:
        raise ValueError("Expected a discriminator field and nonempty branch shapes.")
    variants = {}
    for name, shape in branches.items():
        if not isinstance(name, str) or not isinstance(shape, Mapping):
            raise ValueError("Expected string branch names and object shapes.")
        if discriminator in shape:
            raise ValueError("A branch must not define the discriminator field.")
        variants[name] = _object_schema({discriminator: choice(name), **shape}, "reject", locate_unknown=True)

    def read(value: object, path: Path, issues: list[Issue]) -> dict[str, object] | _Invalid:
        if type(value) is not dict:
            return _issue(issues, path, "type", "Expected a dictionary.")
        field_path = (*path, discriminator)
        tag = value.get(discriminator, _MISSING)
        if tag is _MISSING:
            return _issue(issues, field_path, "required", "A value is required.")
        if type(tag) is not str:
            return _issue(issues, field_path, "type", "Expected a string.")
        variant = variants.get(tag)
        if variant is None:
            return _issue(issues, field_path, "choice", "Expected one of the allowed values.")
        return variant._read(value, path, issues)

    return _required(read)


def preprocess(schema: Schema[T], normalize: Callable[[object], object]) -> Schema[T]:
    """Normalize a submitted value before parsing it."""
    def read(value: object, path: Path, issues: list[Issue]) -> T | _Invalid:
        return schema._read(value if value is _MISSING else normalize(value), path, issues)
    return Schema(read, _optional=schema._optional)


async def _check_async_result(
    result: Success[T] | Failure, inspect: Callable[[T, AddIssue], Awaitable[None]], max_issues: int | None,
) -> Success[T] | Failure:
    if isinstance(result, Failure):
        return result
    issues: list[Issue] = []
    truncated = False

    def add(path: Path, message: str, code: Literal["custom", "required"] = "custom") -> None:
        nonlocal truncated
        if max_issues is not None and len(issues) >= max_issues:
            truncated = True
            return
        issues.append(Issue(tuple(path), code, message))

    await inspect(result.data, add)
    return Failure(tuple(issues), truncated) if issues else result


async def validate_async(
    schema: Schema[T], value: object, inspect: Callable[[T, AddIssue], Awaitable[None]], *,
    max_issues: int | None = None,
) -> Success[T] | Failure:
    """Run an async check after the local schema succeeds."""
    return await _check_async_result(validate(schema, value, max_issues=max_issues), inspect, max_issues)


class ApiIssue(TypedDict):
    path: str
    code: str
    message: str


class ApiValidationError(TypedDict):
    error: Literal["validation_failed"]
    issues: list[ApiIssue]
    truncated: bool


def validation_error_body(failure: Failure) -> ApiValidationError:
    """Format a validation failure as a JSON response body."""
    if not isinstance(failure, Failure):
        raise TypeError("Expected a validation failure.")
    return {
        "error": "validation_failed",
        "issues": [{"path": _issue_pointer(issue.path), "code": issue.code, "message": issue.message}
                   for issue in failure.issues],
        "truncated": failure.truncated,
    }
