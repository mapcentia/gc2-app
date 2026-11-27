import { expect, test } from 'vitest';
import { approvableIds, parseLog, roleLevel, signatures, type WorkflowLogEntry } from './workflowLog';

let nextId = 100;
const entry = (over: Partial<WorkflowLogEntry>): WorkflowLogEntry => ({
  id: nextId--, schema: 'plan', table: 'lokal', gid: 1, version_gid: 1, status: 1, status_name: 'drafted',
  operation: 'update', user: 'bo', author: 'bo', reviewer: null, publisher: null, created: '2026-11-27 12:00:00', roles: {},
  ...over,
});

test('parseLog: the entries of a list; anything else gives none', () => {
  const e = entry({ id: 5 });
  expect(parseLog([e, null, 7, { id: 'x' }])).toEqual([e]);
  expect(parseLog({ entries: [e] })).toEqual([]);
  expect(parseLog(undefined)).toEqual([]);
});

test.each<[string | undefined, number]>([
  ['none', 0], ['author', 1], ['reviewer', 2], ['publisher', 3], [undefined, 0], ['other', 0],
])('roleLevel(%s) is %i', (role, want) => {
  expect(roleLevel(role)).toBe(want);
});

test('approvableIds: only the newest entry of a feature, and only below the caller\'s level', () => {
  const log = [
    entry({ id: 9, gid: 1, version_gid: 1, status: 2, status_name: 'reviewed' }),
    entry({ id: 8, gid: 1, version_gid: 1, status: 1 }),
    entry({ id: 7, gid: 2, version_gid: 2, status: 1 }),
    entry({ id: 6, gid: 3, version_gid: 3, status: 3, status_name: 'published' }),
  ];
  expect([...approvableIds(log, () => 3)]).toEqual([9, 7]);
  // A reviewer can move a draft on, not something already reviewed.
  expect([...approvableIds(log, () => 2)]).toEqual([7]);
  // An author and a user without a role can approve nothing.
  expect([...approvableIds(log, () => 1)]).toEqual([]);
  expect([...approvableIds(log, () => 0)]).toEqual([]);
});

test('approvableIds: a deleted feature cannot be moved on', () => {
  expect([...approvableIds([entry({ id: 9, operation: 'delete' })], () => 3)]).toEqual([]);
});

test('approvableIds: the level is taken per table', () => {
  const log = [
    entry({ id: 9, schema: 'plan', table: 'lokal', status: 2 }),
    entry({ id: 8, schema: 'veje', table: 'midte', status: 2 }),
  ];
  const level = (schema: string, table: string) => (schema === 'veje' && table === 'midte' ? 3 : 2);
  expect([...approvableIds(log, level)]).toEqual([8]);
});

test('approvableIds: the same version_gid in two tables is two features', () => {
  const log = [
    entry({ id: 9, schema: 'plan', table: 'lokal', version_gid: 1 }),
    entry({ id: 8, schema: 'plan', table: 'kommune', version_gid: 1 }),
  ];
  expect([...approvableIds(log, () => 3)]).toEqual([9, 8]);
});

test('approvableIds: newest is decided by id, whatever the order of the list', () => {
  const log = [entry({ id: 3, status: 1 }), entry({ id: 5, status: 3 })];
  expect([...approvableIds(log, () => 3)]).toEqual([]);
});

test('signatures lists who has signed, in workflow order', () => {
  expect(signatures(entry({ author: 'bo', reviewer: 'anna', publisher: null }))).toEqual([
    ['author', 'bo'], ['reviewer', 'anna'],
  ]);
  expect(signatures(entry({ author: null, reviewer: null, publisher: 'mh' }))).toEqual([['publisher', 'mh']]);
  expect(signatures(entry({ author: null }))).toEqual([]);
});
