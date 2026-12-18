// node --experimental-strip-types --test supabase/functions/_shared/gemeinde-gruppen.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  berlinNoonIso,
  can,
  cleanEmail,
  defaultTypes,
  gemeindeRoleName,
  initialStatus,
  isTechnicalEmail,
  parseChanges,
  personsForType,
  planAttendance,
  recordGroups,
  ROLE_ADMIN,
  ROLE_APPLICANT,
  ROLE_HELPER,
  ROLE_PARENT,
  ROLE_PLAYER,
  ROLE_RESPONSIBLE,
  ROLE_VOICE_LEADER,
  STATUS,
  technicalEmail,
  validDate,
  validTime,
} from './gemeinde-gruppen.ts';

test('responsibles and admins may do everything', () => {
  for (const role of [ROLE_ADMIN, ROLE_RESPONSIBLE]) {
    for (const ability of ['manage', 'events', 'record', 'view'] as const) {
      assert.equal(can(role, ability, { attendance_create: false }), true, `${role} ${ability}`);
    }
  }
});

test('helpers record, create Termine unless switched off, never manage', () => {
  assert.equal(can(ROLE_HELPER, 'record'), true);
  assert.equal(can(ROLE_HELPER, 'events'), true);
  assert.equal(can(ROLE_HELPER, 'events', { attendance_create: null }), true);
  assert.equal(can(ROLE_HELPER, 'events', { attendance_create: false }), false);
  assert.equal(can(ROLE_HELPER, 'manage'), false);
});

test('members and parents only view', () => {
  for (const role of [ROLE_PLAYER, ROLE_PARENT]) {
    assert.equal(can(role, 'view'), true);
    assert.equal(can(role, 'record'), false);
    assert.equal(can(role, 'events'), false);
    assert.equal(can(role, 'manage'), false);
  }
  assert.equal(can(ROLE_APPLICANT, 'view'), false);
  assert.equal(can(null, 'view'), false);
});

test('record groups follow "Alle Gruppen pflegen"', () => {
  assert.equal(recordGroups(ROLE_RESPONSIBLE, { attendance_all_groups: false }, [3]), null);
  assert.equal(recordGroups(ROLE_HELPER, null, [3]), null);
  assert.equal(recordGroups(ROLE_HELPER, { attendance_all_groups: true }, [3]), null);
  assert.deepEqual(recordGroups(ROLE_HELPER, { attendance_all_groups: false }, [3]), [3]);
  assert.deepEqual(recordGroups(ROLE_VOICE_LEADER, null, [7]), [7]);
});

test('role names of the Gemeinde App', () => {
  assert.equal(gemeindeRoleName(ROLE_RESPONSIBLE), 'responsible');
  assert.equal(gemeindeRoleName(ROLE_HELPER), 'helper');
  assert.equal(gemeindeRoleName(ROLE_VOICE_LEADER), 'helper');
  assert.equal(gemeindeRoleName(ROLE_PLAYER), 'member');
  assert.equal(gemeindeRoleName(ROLE_ADMIN), 'admin');
  assert.equal(gemeindeRoleName(99), null);
});

test('technical address only for a Gemeinde App id', () => {
  const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
  assert.equal(technicalEmail(id), `gemeinde-${id}@konto.attendix.de`);
  assert.equal(technicalEmail('x@y.de'), null);
  assert.equal(isTechnicalEmail(technicalEmail(id)), true);
  assert.equal(isTechnicalEmail('max@example.org'), false);
});

test('emails, dates and times', () => {
  assert.equal(cleanEmail(' Max@Example.ORG '), 'max@example.org');
  assert.equal(cleanEmail('kein-mail'), null);
  assert.equal(validDate('2026-12-18'), '2026-12-18');
  assert.equal(validDate('2026-02-30'), null);
  assert.equal(validDate('18.12.2026'), null);
  assert.equal(validTime('9:30'), null);
  assert.equal(validTime('09:30'), '09:30');
  assert.equal(validTime('24:00'), null);
});

test('Termin date is noon in Berlin, winter and summer', () => {
  assert.equal(berlinNoonIso('2026-12-18'), '2026-12-18T11:00:00.000Z');
  assert.equal(berlinNoonIso('2026-07-01'), '2026-07-01T10:00:00.000Z');
});

test('persons of a type: active, not paused, groups, extra field', () => {
  const persons = [
    { id: 1, instrument: 10 },
    { id: 2, instrument: 11 },
    { id: 3, instrument: 10, paused: true },
    { id: 4, instrument: 10, left: '2026-01-01' },
    { id: 5, instrument: 10, additional_fields: { f: 'b' } },
  ];
  const all = { id: 't', default_status: 0, relevant_groups: [] };
  assert.deepEqual(personsForType(persons, all).map(p => p.id), [1, 2, 5]);
  assert.deepEqual(personsForType(persons, { ...all, relevant_groups: [10] }).map(p => p.id), [1, 5]);
  const filtered = { ...all, additional_fields_filter: { key: 'f', option: 'a' } };
  assert.deepEqual(personsForType(persons, filtered, [{ id: 'f', defaultValue: 'a' }]).map(p => p.id), [1, 2]);
});

test('planned absence excuses a new Termin', () => {
  const type = { id: 't', default_status: STATUS.neutral };
  const absences = [{ person_id: 1, from_date: '2026-12-17', until_date: '2026-12-20', reason: 'Urlaub' }];
  assert.deepEqual(initialStatus(type, 1, '2026-12-18', absences), { status: STATUS.excused, notes: 'Urlaub' });
  assert.deepEqual(initialStatus(type, 1, '2026-12-21', absences), { status: STATUS.neutral, notes: '' });
  assert.deepEqual(initialStatus({ ...type, available_statuses: [1, 4] }, 1, '2026-12-18', absences), { status: STATUS.neutral, notes: '' });
});

test('attendance batch: updates, inserts, conflicts and denied persons', () => {
  const current = new Map([
    [1, { status: STATUS.neutral, notes: '' }],
    [2, { status: STATUS.excused, notes: 'krank' }],
    [3, { status: STATUS.present, notes: '' }],
  ]);
  const plan = planAttendance([
    { personId: 1, status: STATUS.present, expected: STATUS.neutral },
    { personId: 2, status: STATUS.present, expected: STATUS.neutral },
    { personId: 3, status: STATUS.present },
    { personId: 4, status: STATUS.absent },
    { personId: 9, status: STATUS.absent },
  ], current, new Set([1, 2, 3, 4]));
  assert.deepEqual(plan.updates, [{ personId: 1, status: STATUS.present, notes: '' }]);
  assert.deepEqual(plan.conflicts, [{ personId: 2, current: STATUS.excused, wanted: STATUS.present }]);
  assert.deepEqual(plan.inserts, [{ personId: 4, status: STATUS.absent, notes: '' }]);
  assert.deepEqual(plan.denied, [9]);
});

test('parseChanges rejects malformed batches', () => {
  assert.equal(parseChanges([]), null);
  assert.equal(parseChanges([{ personId: 1, status: 7 }]), null);
  assert.equal(parseChanges([{ personId: 1, status: 1 }, { personId: 1, status: 4 }]), null);
  assert.equal(parseChanges([{ personId: 'x', status: 1 }]), null);
  assert.deepEqual(parseChanges([{ personId: '5', status: 4, notes: ' spät ', expected: 0 }]),
    [{ personId: 5, status: 4, notes: 'spät', expected: 0 }]);
});

test('default types invite every group and keep Putzen out of the average', () => {
  const types = defaultTypes(42);
  assert.deepEqual(types.map(t => t.name), ['Gruppenstunde', 'Sonderstunde', 'Putzen']);
  assert.ok(types.every(t => t.tenant_id === 42 && t.relevant_groups.length === 0));
  assert.equal(types.find(t => t.name === 'Putzen').include_in_average, false);
});
