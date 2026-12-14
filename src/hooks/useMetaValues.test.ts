import { describe, expect, it } from 'vitest';
import { readMetaValues, toOptions } from './useMetaValues';

describe('toOptions', () => {
  it('gives no options for a list that has not been read', () => {
    expect(toOptions(undefined)).toEqual([]);
  });

  it('sorts as a reader would, not by character code', () => {
    expect(toOptions(['Zoner', 'anlæg', 'Veje'])).toEqual([{ value: 'anlæg' }, { value: 'Veje' }, { value: 'Zoner' }]);
  });
});

describe('readMetaValues', () => {
  it('gives the lists the server answered with', async () => {
    const values = { groups: ['Veje'], tags: ['plan', 'vand, spildevand'] };
    expect(await readMetaValues(async () => values)).toEqual(values);
  });

  it('fails when the request fails, so the failure is not kept as an empty answer', async () => {
    const failing = async () => { throw new Error('503'); };
    await expect(readMetaValues(failing)).rejects.toThrow('503');
  });

  it('gives an empty list for one the answer lacks', async () => {
    const partial = async () => ({ groups: ['Veje'] }) as unknown as { groups: string[]; tags: string[] };
    expect(await readMetaValues(partial)).toEqual({ groups: ['Veje'], tags: [] });
  });
});
