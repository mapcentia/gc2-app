import { describe, expect, it } from 'vitest';
import { readMetaValues, toOptions } from './useMetaValues';

describe('toOptions', () => {
  it('gives no options for a list that has not been read', () => {
    expect(toOptions(undefined)).toEqual([]);
  });

  it('keeps the order the server gave', () => {
    expect(toOptions(['b', 'a'])).toEqual([{ value: 'b' }, { value: 'a' }]);
  });
});

describe('readMetaValues', () => {
  it('gives the lists the server answered with', async () => {
    const values = { groups: ['Veje'], tags: ['plan', 'vand, spildevand'] };
    expect(await readMetaValues(async () => values)).toEqual(values);
  });

  it('gives empty lists when the request fails, so the inputs stay free text', async () => {
    const failing = async () => { throw new Error('404'); };
    expect(await readMetaValues(failing)).toEqual({ groups: [], tags: [] });
  });

  it('gives empty lists when the server has no such endpoint in the SDK', async () => {
    const missing = undefined as unknown as () => Promise<{ groups: string[]; tags: string[] }>;
    expect(await readMetaValues(() => missing())).toEqual({ groups: [], tags: [] });
  });

  it('gives an empty list for one the answer lacks', async () => {
    const partial = async () => ({ groups: ['Veje'] }) as unknown as { groups: string[]; tags: string[] };
    expect(await readMetaValues(partial)).toEqual({ groups: ['Veje'], tags: [] });
  });
});
