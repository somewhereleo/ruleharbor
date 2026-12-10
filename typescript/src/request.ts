import { parseFields } from './fields.js';
import type { FieldValidationOptions } from './fields.js';
import { invalid, parse, runValidation } from './schema.js';
import type { Schema, ValidationResult } from './schema.js';

export interface RequestSchemas<P, Q, B> {
  params: Schema<P>;
  query: Schema<Q>;
  body: Schema<B>;
}

export interface RequestInput {
  params: unknown;
  query: Iterable<readonly [string, unknown]>;
  body: unknown;
}

/** Validate independent request sources with a shared issue limit. */
export function validateRequest<P, Q, B>(
  schemas: RequestSchemas<P, Q, B>, input: RequestInput, options: FieldValidationOptions = {},
): ValidationResult<{ params: P; query: Q; body: B }> {
  return runValidation(report => {
    const params = parse(schemas.params, input.params, ['params'], report);
    const query = parseFields(schemas.query, input.query, ['query'], report, options);
    const body = parse(schemas.body, input.body, ['body'], report);
    if (params === invalid || query === invalid || body === invalid) return invalid;
    return { params, query, body };
  }, options);
}
