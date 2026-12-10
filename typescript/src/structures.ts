import { defineRequired, invalid, parse } from './schema.js';
import type { Infer, OptionalSchema, Schema } from './schema.js';
import { checkLengths, choice } from './values.js';

type Shape = Readonly<Record<string, Schema<unknown>>>;
type OptionalKeys<S extends Shape> = {
  [K in keyof S]-?: S[K] extends OptionalSchema<unknown> ? K : never;
}[keyof S];

export type ObjectOutput<S extends Shape> = {
  -readonly [K in Exclude<keyof S, OptionalKeys<S>>]: Infer<S[K]>;
} & {
  -readonly [K in OptionalKeys<S>]?: Exclude<Infer<S[K]>, undefined>;
};

export interface ObjectOptions {
  unknownKeys?: 'strip' | 'reject';
}

export interface ArrayOptions {
  minLength?: number;
  maxLength?: number;
}

export function object<const S extends Shape>(shape: S, options: ObjectOptions = {}): Schema<ObjectOutput<S>> {
  return compileObject(shape, options) as Schema<ObjectOutput<S>>;
}

/** Validate only the submitted properties of a replacement-field patch. */
export function patchObject<const S extends Shape>(shape: S): Schema<Partial<ObjectOutput<S>>> {
  return compileObject(shape, { unknownKeys: 'reject' }, undefined, true) as Schema<Partial<ObjectOutput<S>>>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === null || prototype === Object.prototype;
}

function compileObject(
  shape: Shape, options: ObjectOptions, tag?: readonly [string, Schema<string>], patch = false,
) {
  const { unknownKeys = 'strip' } = options;
  if (unknownKeys !== 'strip' && unknownKeys !== 'reject') throw new TypeError('Invalid unknown key policy.');
  const entries = Object.getOwnPropertyNames(shape).map(name => {
    const descriptor = Object.getOwnPropertyDescriptor(shape, name);
    if (!descriptor || !('value' in descriptor)) throw new TypeError('Schema fields must be data properties.');
    return [name, descriptor.value as Schema<unknown>] as const;
  });
  if (Object.getOwnPropertySymbols(shape).length > 0) throw new TypeError('Schema fields must have string keys.');
  if (tag) {
    if (Object.hasOwn(shape, tag[0])) throw new TypeError('A branch must not define the discriminator field.');
    entries.unshift(tag);
  }
  const names = new Set(entries.map(([name]) => name));

  return defineRequired((input, path, report) => {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      return report(path, 'type', 'Expected an object.');
    }
    if (!isPlainObject(input)) return report(path, 'type', 'Expected a plain object.');
    let failed = false;
    if (unknownKeys === 'reject') {
      if (tag || patch) {
        for (const name of Object.keys(input)) {
          if (!names.has(name)) {
            report([...path, name], 'unknown_key', 'The object contains an unrecognized field.');
            failed = true;
          }
        }
      } else if (Object.keys(input).some(name => !names.has(name))) {
        report(path, 'unknown_key', 'The object contains unrecognized fields.');
        failed = true;
      }
    }
    const output: Array<[string, unknown]> = [];
    for (const [name, rule] of entries) {
      const descriptor = Object.getOwnPropertyDescriptor(input, name);
      if (patch && !descriptor) continue;
      const fieldPath = [...path, name];
      const value = descriptor && !('value' in descriptor)
        ? report(fieldPath, 'type', 'Expected a data property.')
        : parse(rule, descriptor?.value, fieldPath, report);
      if (value === invalid) failed = true;
      else if (value !== undefined) output.push([name, value]);
    }
    return failed ? invalid : Object.fromEntries(output);
  });
}

type Branches = Readonly<Record<string, Shape>>;

type BranchKey<B> = Extract<keyof B, string | number>;
export type DiscriminatedOutput<K extends string, B extends Branches> = string extends K ? Record<string, unknown> : {
  [Tag in BranchKey<B>]: Record<K, `${Tag}`> & ObjectOutput<B[Tag]>;
}[BranchKey<B>];

/** Select one strict object shape using a required string field. */
export function discriminatedObject<const K extends string, const B extends Branches>(
  discriminator: K, branches: B,
): Schema<DiscriminatedOutput<K, B>> {
  if (typeof discriminator !== 'string' || !discriminator.length || !isPlainObject(branches)) {
    throw new TypeError('Expected a discriminator field and branch shapes.');
  }
  const variants = new Map<string, Schema<Record<string, unknown>>>();
  if (Object.getOwnPropertySymbols(branches).length) throw new TypeError('Branch names must be strings.');
  for (const name of Object.getOwnPropertyNames(branches)) {
    const branch = Object.getOwnPropertyDescriptor(branches, name);
    if (!branch || !('value' in branch) || !isPlainObject(branch.value)) {
      throw new TypeError('Expected a plain object shape for each branch.');
    }
    variants.set(name, compileObject(branch.value as Shape, { unknownKeys: 'reject' }, [discriminator, choice([name])]));
  }
  if (!variants.size) throw new TypeError('Expected at least one branch.');

  return defineRequired((input, path, report) => {
    if (!isPlainObject(input)) return report(path, 'type', 'Expected a plain object.');
    const fieldPath = [...path, discriminator];
    const field = Object.getOwnPropertyDescriptor(input, discriminator);
    if (!field || ('value' in field && field.value === undefined)) return report(fieldPath, 'required', 'A value is required.');
    if (!('value' in field) || typeof field.value !== 'string') return report(fieldPath, 'type', 'Expected a string.');
    const variant = variants.get(field.value);
    if (!variant) return report(fieldPath, 'choice', 'Expected one of the allowed values.');
    return parse(variant, input, path, report) as DiscriminatedOutput<K, B> | typeof invalid;
  });
}

export function array<T>(item: Schema<T>, options: ArrayOptions = {}): Schema<T[]> {
  const { minLength = 0, maxLength = 1000 } = options;
  checkLengths(minLength, maxLength);

  return defineRequired((input, path, report) => {
    if (!Array.isArray(input)) return report(path, 'type', 'Expected an array.');
    const { length } = input;
    if (length < minLength) return report(path, 'min', `Expected at least ${minLength} items.`);
    if (length > maxLength) return report(path, 'max', `Expected at most ${maxLength} items.`);
    let failed = false;
    const output: T[] = [];
    for (let index = 0; index < length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(input, index);
      const itemPath = [...path, index];
      const value = descriptor && 'value' in descriptor
        ? parse(item, descriptor.value, itemPath, report)
        : report(itemPath, 'type', 'Expected an array item.');
      if (value === invalid) failed = true;
      else output.push(value);
    }
    return failed ? invalid : output;
  });
}
