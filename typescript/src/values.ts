import { defineRequired } from './schema.js';
import type { Schema } from './schema.js';

interface LengthBounds {
  minLength?: number;
  maxLength?: number;
}

export interface StringOptions extends LengthBounds {
  trim?: boolean;
}

export interface NumberOptions {
  min?: number;
  max?: number;
  integer?: boolean;
  coerce?: boolean;
}

export interface BooleanOptions {
  coerce?: boolean;
}

export function checkLengths(min: number, max: number): void {
  if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min < 0 || max < min) {
    throw new RangeError('Length limits must be nonnegative integers in ascending order.');
  }
}

export function string(options: StringOptions = {}): Schema<string> {
  const { trim = false, minLength = 0, maxLength = Number.MAX_SAFE_INTEGER } = options;
  checkLengths(minLength, maxLength);
  return defineRequired((input, path, report) => {
    if (typeof input !== 'string') return report(path, 'type', 'Expected a string.');
    const value = trim ? input.trim() : input;
    if (value.length < minLength) return report(path, 'min', `Expected at least ${minLength} characters.`);
    if (value.length > maxLength) return report(path, 'max', `Expected at most ${maxLength} characters.`);
    return value;
  });
}

export function number(options: NumberOptions = {}): Schema<number> {
  const { min, max, integer = false, coerce = false } = options;
  if ((min !== undefined && !Number.isFinite(min)) || (max !== undefined && !Number.isFinite(max)) ||
      (min !== undefined && max !== undefined && min > max)) {
    throw new RangeError('Number limits must be finite and in ascending order.');
  }
  return defineRequired((input, path, report) => {
    const value = coerce && typeof input === 'string' && /^-?\d+(?:\.\d+)?$/.test(input)
      ? Number(input) : input;
    if (typeof value !== 'number' || !Number.isFinite(value)) return report(path, 'type', 'Expected a finite number.');
    if (integer && !Number.isSafeInteger(value)) return report(path, 'format', 'Expected a safe integer.');
    if (min !== undefined && value < min) return report(path, 'min', `Expected a number of at least ${min}.`);
    if (max !== undefined && value > max) return report(path, 'max', `Expected a number of at most ${max}.`);
    return value;
  });
}

export function boolean(options: BooleanOptions = {}): Schema<boolean> {
  const { coerce = false } = options;
  return defineRequired((input, path, report) => {
    if (typeof input === 'boolean') return input;
    if (coerce && (input === 'true' || input === 'false')) return input === 'true';
    return report(path, 'type', 'Expected a boolean.');
  });
}

function format(check: (value: string) => boolean, message: string): Schema<string> {
  return defineRequired((input, path, report) => {
    if (typeof input !== 'string') return report(path, 'type', 'Expected a string.');
    return check(input) ? input : report(path, 'format', message);
  });
}

export function email(): Schema<string> {
  return format(value => {
    if (value.length > 254) return false;
    const [local, domain, ...extra] = value.split('@');
    return Boolean(local && domain && extra.length === 0 && local.length <= 64 &&
      /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/i.test(local) &&
      domain.includes('.') &&
      domain.split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)));
  }, 'Expected an email address.');
}

export function url(): Schema<string> {
  return format(value => {
    if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return false;
    try {
      const parsed = new URL(value);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
        Boolean(parsed.hostname) && !parsed.username && !parsed.password;
    } catch {
      return false;
    }
  }, 'Expected an absolute HTTP or HTTPS URL without credentials.');
}

export function phone(): Schema<string> {
  return format(value => /^\+[1-9][0-9]{1,14}$/.test(value), 'Expected an international phone number starting with +.');
}

export function choice<const T extends string>(values: readonly [T, ...T[]]): Schema<T> {
  if (!Array.isArray(values) || values.length === 0 || Array.from(values).some(value => typeof value !== 'string')) {
    throw new TypeError('Expected a nonempty array of strings.');
  }
  const allowed = new Set<string>(values);
  return defineRequired((input, path, report) => {
    if (typeof input !== 'string') return report(path, 'type', 'Expected a string.');
    return allowed.has(input) ? input as T : report(path, 'choice', 'Expected one of the allowed values.');
  });
}
