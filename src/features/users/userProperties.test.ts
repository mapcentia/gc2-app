import { describe, it, expect } from 'vitest';
import { propertiesToText, textToProperties, isPropertiesText, propertiesChange } from './userProperties';

describe('propertiesToText', () => {
  it('is empty for null, undefined and empty string', () => {
    expect(propertiesToText(null)).toBe('');
    expect(propertiesToText(undefined)).toBe('');
    expect(propertiesToText('')).toBe('');
  });
  it('pretty-prints objects and arrays', () => {
    expect(propertiesToText({ a: { b: 1 } })).toBe('{\n  "a": {\n    "b": 1\n  }\n}');
    expect(propertiesToText([1, 2])).toBe('[\n  1,\n  2\n]');
  });
  it('parses a legacy JSON-encoded string before formatting', () => {
    expect(propertiesToText('{"a":1}')).toBe('{\n  "a": 1\n}');
  });
  it('keeps falsy and plain-string values', () => {
    expect(propertiesToText(0)).toBe('0');
    expect(propertiesToText(false)).toBe('false');
    expect(propertiesToText('hello')).toBe('"hello"');
  });
});

describe('textToProperties', () => {
  it('is null for blank text', () => {
    expect(textToProperties('')).toBeNull();
    expect(textToProperties('  \n ')).toBeNull();
  });
  it('parses any JSON value', () => {
    expect(textToProperties('{"a":[1,{"b":null}]}')).toEqual({ a: [1, { b: null }] });
    expect(textToProperties('[1,2]')).toEqual([1, 2]);
    expect(textToProperties('"x"')).toBe('x');
    expect(textToProperties('0')).toBe(0);
  });
  it('throws on invalid JSON', () => {
    expect(() => textToProperties('{a:1}')).toThrow(SyntaxError);
  });
  it('round-trips through propertiesToText', () => {
    const v = { roles: ['a'], n: 0, nested: { ok: false } };
    expect(textToProperties(propertiesToText(v))).toEqual(v);
  });
});

describe('isPropertiesText', () => {
  it('accepts blank text, objects and arrays', () => {
    expect(isPropertiesText('')).toBe(true);
    expect(isPropertiesText('  \n')).toBe(true);
    expect(isPropertiesText('{"a":1}')).toBe(true);
    expect(isPropertiesText('[1,2]')).toBe(true);
  });
  it('rejects invalid JSON', () => {
    expect(isPropertiesText('{a:1}')).toBe(false);
  });
  it('rejects scalars and null, which the API does not store', () => {
    expect(isPropertiesText('"x"')).toBe(false);
    expect(isPropertiesText('0')).toBe(false);
    expect(isPropertiesText('true')).toBe(false);
    expect(isPropertiesText('null')).toBe(false);
  });
});

describe('isPropertiesText (empty containers)', () => {
  it('rejects an empty object or array, which the API refuses', () => {
    expect(isPropertiesText('{}')).toBe(false);
    expect(isPropertiesText('[]')).toBe(false);
    expect(isPropertiesText(' { } ')).toBe(false);
  });
});

describe('propertiesChange', () => {
  it('sends nothing when the text is unchanged from the stored value', () => {
    expect(propertiesChange(propertiesToText({ a: {} }), { a: {} })).toEqual({});
    expect(propertiesChange(propertiesToText('{"a":1}'), '{"a":1}')).toEqual({});
  });
  it('sends nothing when blank and nothing is stored', () => {
    expect(propertiesChange('', undefined)).toEqual({});
    expect(propertiesChange('  ', null)).toEqual({});
  });
  it('sends the parsed value when changed or new', () => {
    expect(propertiesChange('{"a":2}', { a: 1 })).toEqual({ properties: { a: 2 } });
    expect(propertiesChange('{"a":2}', undefined)).toEqual({ properties: { a: 2 } });
  });
  it('sends null when a stored value is cleared', () => {
    expect(propertiesChange('', { a: 1 })).toEqual({ properties: null });
  });
});
