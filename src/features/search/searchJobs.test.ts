import { expect, test } from 'vitest';
import type { SearchJob } from '@mapcentia/gc2-sdk';
import { activeJobFor, canRepeat, hasDetails, isActive, justSucceeded, serverHasJobs } from './searchJobs';

function job(over: Partial<SearchJob>): SearchJob {
  return {
    uuid: 'u1', schema: 'dar', table: 'adresser', index: 'mydb_dar_adresser', status: 'succeeded', stale: false,
    indexed: 10, errors: false, errors_in: [], error: null, username: 'mydb', host: null, created: '2026-12-03',
    started: null, finished: null, heartbeat: null, cancel_requested: null, _links: { self: '' }, ...over,
  };
}

test.each<[SearchJob['status'], boolean]>([
  ['pending', true], ['running', true], ['succeeded', false], ['failed', false], ['cancelled', false],
])('isActive(%s) is %s', (status, want) => {
  expect(isActive(job({ status }))).toBe(want);
  expect(canRepeat(job({ status }))).toBe(!want);
});

test('activeJobFor: the pending or running job of the relation', () => {
  const jobs = [
    job({ uuid: 'a', status: 'succeeded' }),
    job({ uuid: 'b', status: 'running', table: 'veje' }),
    job({ uuid: 'c', status: 'pending' }),
  ];
  expect(activeJobFor(jobs, 'dar', 'adresser')?.uuid).toBe('c');
  expect(activeJobFor(jobs, 'dar', 'veje')?.uuid).toBe('b');
  expect(activeJobFor(jobs, 'dar', 'andet')).toBeUndefined();
  expect(activeJobFor(undefined, 'dar', 'adresser')).toBeUndefined();
  expect(activeJobFor(jobs, null, null)).toBeUndefined();
});

test('hasDetails: a failure text or rejected documents', () => {
  expect(hasDetails(job({}))).toBe(false);
  expect(hasDetails(job({ error: 'no primary key' }))).toBe(true);
  expect(hasDetails(job({ errors: true, errors_in: [{ id: 1 }] }))).toBe(true);
});

test('justSucceeded: jobs that were active before and have succeeded now', () => {
  const before = [job({ uuid: 'a', status: 'running' }), job({ uuid: 'b', status: 'running' }), job({ uuid: 'c', status: 'succeeded' })];
  const now = [job({ uuid: 'a', status: 'succeeded' }), job({ uuid: 'b', status: 'failed' }), job({ uuid: 'c', status: 'succeeded' })];
  expect(justSucceeded(before, now).map((j) => j.uuid)).toEqual(['a']);
  expect(justSucceeded(undefined, now)).toEqual([]);
});

test('serverHasJobs: only a 404 means the server is too old', () => {
  expect(serverHasJobs(null)).toBe(true);
  expect(serverHasJobs({ status: 404 })).toBe(false);
  expect(serverHasJobs({ status: 500 })).toBe(true);
  expect(serverHasJobs(new Error('network'))).toBe(true);
});
