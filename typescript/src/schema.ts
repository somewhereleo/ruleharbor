export type IssueCode = 'required' | 'type' | 'format' | 'min' | 'max' | 'unknown_key' | 'custom' | 'duplicate_field' | 'choice';
export type PathSegment = string | number;

export interface ValidationIssue {
  path: readonly PathSegment[];
  code: IssueCode;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; issues: ValidationIssue[]; truncated?: true };

export interface ValidationOptions {
  maxIssues?: number;
}

const read = Symbol('ruleharbor.read');
export const invalid = Symbol('ruleharbor.invalid');
type Rejection = typeof invalid;
export type Report = (path: readonly PathSegment[], code: IssueCode, message: string) => Rejection;

type Parser<T> = (input: unknown, path: readonly PathSegment[], report: Report) => T | Rejection;

export interface Schema<T> {
  readonly [read]: Parser<T>;
}

export interface OptionalSchema<T> extends Schema<T | undefined> {
  readonly optional: true;
}

export type Infer<S extends Schema<unknown>> = S extends Schema<infer T> ? T : never;

export function schema<T>(parser: Parser<T>): Schema<T> {
  return { [read]: parser };
}

export function parse<T>(
  target: Schema<T>, input: unknown, path: readonly PathSegment[], report: Report,
): T | Rejection {
  return target[read](input, path, report);
}

export function defineRequired<T>(parser: Parser<T>): Schema<T> {
  return schema((input, path, report) => input === undefined
    ? report(path, 'required', 'A value is required.')
    : parser(input, path, report));
}

export function optional<T>(target: Schema<T>): OptionalSchema<T> {
  return {
    optional: true,
    [read]: (input, path, report) => input === undefined ? undefined : parse(target, input, path, report),
  };
}

export function nullable<T>(target: OptionalSchema<T>): OptionalSchema<T | null>;
export function nullable<T>(target: Schema<T>): Schema<T | null>;
export function nullable<T>(target: Schema<T | undefined>): Schema<T | null | undefined> {
  const wrapped = schema<T | null | undefined>((input, path, report) =>
    input === null ? null : parse(target, input, path, report));
  return 'optional' in target ? { ...wrapped, optional: true } as OptionalSchema<T | null> : wrapped;
}

export function refine<T>(
  target: OptionalSchema<T>, predicate: (value: T) => boolean, message?: string,
): OptionalSchema<T>;
export function refine<T>(
  target: Schema<T>, predicate: (value: T) => boolean, message?: string,
): Schema<T>;
export function refine<T>(
  target: Schema<T> | OptionalSchema<T>,
  predicate: (value: T) => boolean,
  message = 'The value does not satisfy the rule.',
): Schema<T | undefined> {
  const parser: Parser<T | undefined> = (input, path, report) => {
    const value = parse<T | undefined>(target, input, path, report);
    if (value === invalid || (value === undefined && 'optional' in target)) return value;
    return predicate(value as T) === true ? value : report(path, 'custom', message);
  };
  return 'optional' in target ? { ...schema(parser), optional: true } as OptionalSchema<T> : schema(parser);
}

export function runValidation<T>(
  inspect: (report: Report) => T | Rejection, options: ValidationOptions,
): ValidationResult<T> {
  const { maxIssues } = options;
  if (maxIssues !== undefined && (!Number.isSafeInteger(maxIssues) || maxIssues < 1)) {
    throw new RangeError('maxIssues must be a positive safe integer.');
  }
  const issues: ValidationIssue[] = [];
  const issueLimitReached = Symbol('ruleharbor.issueLimitReached');
  try {
    const data = inspect((path, code, message) => {
      if (maxIssues !== undefined && issues.length >= maxIssues) throw issueLimitReached;
      issues.push({ path, code, message });
      return invalid;
    });
    return data === invalid ? { ok: false, issues } : { ok: true, data };
  } catch (error) {
    if (error !== issueLimitReached) throw error;
    return { ok: false, issues, truncated: true };
  }
}

export function validate<T>(
  target: Schema<T>, input: unknown, options: ValidationOptions = {},
): ValidationResult<T> {
  return runValidation(report => parse(target, input, [], report), options);
}

export type AddIssue = (path: readonly PathSegment[], message: string, code?: 'custom' | 'required') => void;

export function check<T>(target: OptionalSchema<T>, inspect: (value: T, add: AddIssue) => void): OptionalSchema<T>;
export function check<T>(target: Schema<T>, inspect: (value: T, add: AddIssue) => void): Schema<T>;
export function check<T>(target: Schema<T> | OptionalSchema<T>, inspect: (value: T, add: AddIssue) => void): Schema<T | undefined> {
  const parser: Parser<T | undefined> = (input, path, report) => {
    const value = parse<T | undefined>(target, input, path, report);
    if (value === invalid || (value === undefined && 'optional' in target)) return value;
    let valid = true;
    inspect(value as T, (relative, message, code = 'custom') => {
      valid = false;
      report([...path, ...relative], code, message);
    });
    return valid ? value : invalid;
  };
  return 'optional' in target ? { ...schema(parser), optional: true } as OptionalSchema<T> : schema(parser);
}

export function requiredWhen<T extends object, K extends Extract<keyof T, string>>(
  target: Schema<T>, field: K, condition: (value: T) => boolean,
  message = 'A value is required.',
): Schema<T> {
  return check(target, (value, add) => {
    if (condition(value) && (!Object.hasOwn(value, field) || value[field] === undefined)) {
      add([field], message, 'required');
    }
  });
}

function issuePointer(path: readonly PathSegment[]): string {
  return path.map(part => '/' + String(part).replace(/~/g, '~0').replace(/\//g, '~1')).join('');
}

export function groupIssues(issues: readonly ValidationIssue[]): Map<string, ValidationIssue[]> {
  const grouped = new Map<string, ValidationIssue[]>();
  for (const issue of issues) {
    const pointer = issuePointer(issue.path);
    const current = grouped.get(pointer);
    if (current) current.push(issue);
    else grouped.set(pointer, [issue]);
  }
  return grouped;
}

/** Normalize input before running the schema. Missing values remain missing. */
export function preprocess<T>(target: OptionalSchema<T>, normalize: (input: unknown) => unknown): OptionalSchema<T>;
export function preprocess<T>(target: Schema<T>, normalize: (input: unknown) => unknown): Schema<T>;
export function preprocess<T>(target: Schema<T | undefined>, normalize: (input: unknown) => unknown): Schema<T | undefined> {
  const wrapped = schema<T | undefined>((input, path, report) =>
    parse(target, input === undefined ? input : normalize(input), path, report));
  return 'optional' in target ? { ...wrapped, optional: true } as OptionalSchema<T> : wrapped;
}

export type AsyncCheck<T> = (value: T, addIssue: AddIssue) => Promise<void>;

export async function checkAsyncResult<T>(
  result: ValidationResult<T>, inspect: AsyncCheck<T>, { maxIssues }: ValidationOptions,
): Promise<ValidationResult<T>> {
  if (!result.ok) return result;
  const issues: ValidationIssue[] = [];
  let truncated = false;
  await inspect(result.data, (path, message, code = 'custom') => {
    if (maxIssues !== undefined && issues.length >= maxIssues) {
      truncated = true;
      return;
    }
    issues.push({ path: [...path], code, message });
  });
  return issues.length ? { ok: false, issues, ...(truncated ? { truncated: true } : {}) } : result;
}

/** Run an asynchronous check only after synchronous validation succeeds. */
export async function validateAsync<T>(
  target: Schema<T>, input: unknown, inspect: AsyncCheck<T>, options: ValidationOptions = {},
): Promise<ValidationResult<T>> {
  return checkAsyncResult(validate(target, input, options), inspect, options);
}


export interface ApiValidationError {
  error: 'validation_failed';
  issues: { path: string; code: IssueCode; message: string }[];
  truncated: boolean;
}

/** Format a validation failure as a JSON response body. */
export function validationErrorBody(failure: Extract<ValidationResult<unknown>, { ok: false }>): ApiValidationError {
  if (!failure || failure.ok !== false) throw new TypeError('Expected a validation failure.');
  return {
    error: 'validation_failed',
    issues: failure.issues.map(({ path, code, message }) => ({ path: issuePointer(path), code, message })),
    truncated: failure.truncated === true,
  };
}
