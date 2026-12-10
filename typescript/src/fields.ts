import { checkAsyncResult, invalid, parse, runValidation } from './schema.js';
import type { AsyncCheck, PathSegment, Report, Schema, ValidationOptions, ValidationResult } from './schema.js';

export type RepeatedFieldPolicy = 'reject' | 'first' | 'last' | 'array';

export interface FieldValidationOptions extends ValidationOptions {
  repeated?: Readonly<Record<string, RepeatedFieldPolicy>>;
  maxFields?: number;
}

export function validateFields<T>(
  target: Schema<T>,
  entries: Iterable<readonly [string, unknown]>,
  options: FieldValidationOptions = {},
): ValidationResult<T> {
  return runValidation(report => parseFields(target, entries, [], report, options), options);
}

export function parseFields<T>(target: Schema<T>, entries: Iterable<readonly [string, unknown]>,
  path: readonly PathSegment[], report: Report, options: FieldValidationOptions): T | typeof invalid {
  const { repeated = {}, maxFields = 1000 } = options;
  if (!Number.isSafeInteger(maxFields) || maxFields < 0) {
    throw new RangeError('maxFields must be a nonnegative safe integer.');
  }
  const policies = new Map(Object.entries(repeated));
  for (const policy of policies.values()) {
    if (!['reject', 'first', 'last', 'array'].includes(policy)) {
      throw new TypeError('Invalid repeated field policy.');
    }
  }
  const fields = new Map<string, string | string[]>();
  const duplicates = new Set<string>();
  let count = 0;
  let failed = false;
  for (const entry of entries) {
    if (++count > maxFields) return report(path, 'max', `Expected at most ${maxFields} field entries.`);
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'string' ||
        entry.length !== 2) {
      report(path, 'type', 'Expected a field name and text value.');
      failed = true;
      continue;
    }
    const [key, value] = entry;
    const policy = policies.get(key) ?? 'reject';
    const previous = fields.get(key);
    if (policy === 'array') {
      if (Array.isArray(previous)) previous.push(value);
      else fields.set(key, [value]);
    } else if (previous === undefined || policy === 'last') {
      fields.set(key, value);
    } else if (policy === 'reject' && !duplicates.has(key)) {
      duplicates.add(key);
      report(path, 'duplicate_field', 'A field was submitted more than once.');
      failed = true;
    }
  }

  return failed ? invalid : parse(target, Object.fromEntries(fields), path, report);
}

export async function validateFieldsAsync<T>(
  target: Schema<T>, entries: Iterable<readonly [string, unknown]>,
  inspect: AsyncCheck<T>, options: FieldValidationOptions = {},
): Promise<ValidationResult<T>> {
  return checkAsyncResult(validateFields(target, entries, options), inspect, options);
}
