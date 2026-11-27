import { expect, test } from 'vitest';
import { roleRows, tableWorkflowState } from './workflowRoles';

test('roleRows: every sub-user with their role, "none" when they have none, by name', () => {
  expect(
    roleRows(['carl', 'anna', 'bo'], [{ subuser: 'bo', role: 'reviewer' }, { subuser: 'anna', role: 'author' }]),
  ).toEqual([
    { subuser: 'anna', role: 'author' },
    { subuser: 'bo', role: 'reviewer' },
    { subuser: 'carl', role: 'none' },
  ]);
});

test('roleRows: a role for a user that is not in the user list is still shown', () => {
  expect(roleRows(['anna'], [{ subuser: 'zoe', role: 'publisher' }])).toEqual([
    { subuser: 'anna', role: 'none' },
    { subuser: 'zoe', role: 'publisher' },
  ]);
});

test('roleRows: without a user list (a sub-user cannot read it) only the roles are shown', () => {
  expect(roleRows(null, [{ subuser: 'bo', role: 'reviewer' }, { subuser: 'al', role: 'none' }])).toEqual([
    { subuser: 'al', role: 'none' },
    { subuser: 'bo', role: 'reviewer' },
  ]);
});

test('roleRows: a user listed twice gives one row', () => {
  expect(roleRows(['anna', 'anna'], [])).toEqual([{ subuser: 'anna', role: 'none' }]);
});

test.each<[Record<string, unknown> | undefined, ReturnType<typeof tableWorkflowState>]>([
  // An older server sends neither field, and views cannot be versioned.
  [undefined, null],
  [{ _type: 'TABLE' }, null],
  [{ _type: 'VIEW', versioning: false, workflow: false }, null],
  [{ _type: 'TABLE', versioning: false, workflow: false }, { versioning: false, workflow: false }],
  [{ _type: 'TABLE', versioning: true }, { versioning: true, workflow: false }],
  [{ _type: 'TABLE', versioning: true, workflow: true }, { versioning: true, workflow: true }],
])('tableWorkflowState(%j)', (table, want) => {
  expect(tableWorkflowState(table)).toEqual(want);
});
