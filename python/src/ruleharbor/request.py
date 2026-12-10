"""Validate separate request inputs with a shared issue budget."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from typing import Generic, TypeVar

from .fields import RepeatedFieldPolicy, _parse_fields
from .schema import Failure, Issue, Schema, Success, _INVALID, _Invalid, _run_validation

P = TypeVar("P")
Q = TypeVar("Q")
B = TypeVar("B")


@dataclass(frozen=True)
class RequestSchemas(Generic[P, Q, B]):
    params: Schema[P]
    query: Schema[Q]
    body: Schema[B]


@dataclass(frozen=True)
class RequestData(Generic[P, Q, B]):
    params: P
    query: Q
    body: B


def validate_request(
    schemas: RequestSchemas[P, Q, B], *, params: object, query: Iterable[tuple[str, object]], body: object,
    repeated: Mapping[str, RepeatedFieldPolicy] | None = None, max_fields: int = 1000, max_issues: int | None = None,
) -> Success[RequestData[P, Q, B]] | Failure:
    """Validate path parameters, decoded query pairs, and the decoded body."""
    def read(issues: list[Issue]) -> RequestData[P, Q, B] | _Invalid:
        parsed_params = schemas.params._read(params, ("params",), issues)
        parsed_query = _parse_fields(schemas.query, query, ("query",), issues, repeated=repeated, max_fields=max_fields)
        parsed_body = schemas.body._read(body, ("body",), issues)
        if isinstance(parsed_params, _Invalid) or isinstance(parsed_query, _Invalid) or isinstance(parsed_body, _Invalid):
            return _INVALID
        return RequestData(parsed_params, parsed_query, parsed_body)
    return _run_validation(read, max_issues)
