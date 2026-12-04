import { expect, test, vi } from 'vitest';

vi.mock('../../baas/adminClient', () => ({ getAdminClient: () => ({}) }));

import { canRefreshConcurrently, isActive, justSucceeded, needsFirstRefresh, viewsAvailable, type RefreshJob, type ViewInfo } from './views';

const view = (over: Partial<ViewInfo>): ViewInfo => ({ name: 'v', definition: 'SELECT 1', materialized: false, populated: null, ...over });
const job = (uuid: string, status: RefreshJob['status']): RefreshJob => ({
  uuid, schema: 's', view: 'v', concurrently: false, status, stale: false, error: null, username: null,
  created: '', started: null, finished: null, cancel_requested: null,
});

test.each<[RefreshJob['status'], boolean]>([
  ['pending', true], ['running', true], ['succeeded', false], ['failed', false], ['cancelled', false],
])('isActive(%s) is %s', (status, want) => {
  expect(isActive({ status })).toBe(want);
});

test('justSucceeded: jobs that were active before and have succeeded now', () => {
  const before = [job('a', 'running'), job('b', 'pending'), job('c', 'succeeded')];
  const now = [job('a', 'succeeded'), job('b', 'failed'), job('c', 'succeeded')];
  expect(justSucceeded(before, now).map((j) => j.uuid)).toEqual(['a']);
  expect(justSucceeded(undefined, now)).toEqual([]);
});

test('viewsAvailable: not on an older server (404) and not for a sub-user (403)', () => {
  expect(viewsAvailable(null)).toBe(true);
  expect(viewsAvailable({ status: 404 })).toBe(false);
  expect(viewsAvailable({ status: 403 })).toBe(false);
  expect(viewsAvailable({ status: 500 })).toBe(true);
});

test('needsFirstRefresh: only a materialized view without data', () => {
  expect(needsFirstRefresh(view({}))).toBe(false);
  expect(needsFirstRefresh(view({ materialized: true, populated: false }))).toBe(true);
  expect(needsFirstRefresh(view({ materialized: true, populated: true }))).toBe(false);
  expect(needsFirstRefresh(undefined)).toBe(false);
});

test('canRefreshConcurrently: only a materialized view that holds data', () => {
  expect(canRefreshConcurrently(view({ materialized: true, populated: true }))).toBe(true);
  expect(canRefreshConcurrently(view({ materialized: true, populated: false }))).toBe(false);
  expect(canRefreshConcurrently(view({}))).toBe(false);
});
