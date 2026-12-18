import { describe, it, expect } from 'vitest';
import { randomUUID } from './polyfills';

describe('randomUUID polyfill', () => {
  it('returns a version 4 UUID', () => {
    expect(randomUUID()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
  it('returns a new value each call', () => {
    expect(randomUUID()).not.toBe(randomUUID());
  });
});
