import { describe, expect, it, vi } from 'vitest';
import { DbService } from './db.service';

const LINK = '0b1f6a52-3c1d-4c0e-9a8e-2f7d5f0c1a2b';
const proto = DbService.prototype as any;

/** A stand-in for the service with only what addPlayerToAttendancesByDate uses. */
function fakeDb(attendances: unknown[]) {
  return {
    attendanceTypes: () => [],
    tenant: () => undefined,
    getAttendancesByDate: vi.fn().mockResolvedValue(attendances),
    getAttendanceTypes: vi.fn().mockResolvedValue([
      { id: 't1', relevant_groups: [], default_status: 1, additional_fields_filter: { key: 'f1', option: 'a' } },
    ]),
    getPersonAttendancesForTenant: vi.fn().mockResolvedValue([]),
    getPersonAttendances: vi.fn().mockResolvedValue([]),
    addPersonAttendances: vi.fn().mockResolvedValue(undefined),
    tenantSvc: {
      getTenantById: vi.fn().mockResolvedValue({ additional_fields: [] }),
      getTenantByRegisterId: vi.fn().mockResolvedValue({ id: 3, additional_fields: [{ id: 'f1', defaultValue: 'a' }] }),
    },
  };
}

describe('DbService: attendances of a sign-up by link', () => {
  const player = { id: 5, joined: '2026-12-01', instrument: 2, additional_fields: {} };

  it('stops before reading anything else when there are no attendances', async () => {
    const db = fakeDb([]);
    await proto.addPlayerToAttendancesByDate.call(db, player, 3, LINK);
    expect(db.getAttendanceTypes).not.toHaveBeenCalled();
    expect(db.tenantSvc.getTenantById).not.toHaveBeenCalled();
    expect(db.tenantSvc.getTenantByRegisterId).not.toHaveBeenCalled();
    expect(db.addPersonAttendances).not.toHaveBeenCalled();
  });

  it('takes the extra fields from the link, not from the group row', async () => {
    const db = fakeDb([{ id: 'a1', type_id: 't1' }]);
    await proto.addPlayerToAttendancesByDate.call(db, player, 3, LINK);
    expect(db.tenantSvc.getTenantByRegisterId).toHaveBeenCalledWith(LINK);
    expect(db.tenantSvc.getTenantById).not.toHaveBeenCalled();
    expect(db.addPersonAttendances).toHaveBeenCalledWith([
      { attendance_id: 'a1', person_id: 5, notes: '', status: 1 },
    ]);
  });

  it('still reads the group row when a lead adds someone', async () => {
    const db = fakeDb([{ id: 'a1', type_id: 't1' }]);
    await proto.addPlayerToAttendancesByDate.call(db, player, 3);
    expect(db.tenantSvc.getTenantById).toHaveBeenCalledWith(3);
    expect(db.tenantSvc.getTenantByRegisterId).not.toHaveBeenCalled();
  });

  it('does not fail the registration when adding to attendances fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const db = { addPlayerToAttendancesByDate: vi.fn().mockRejectedValue(new Error('denied')) };
    await expect(proto.addRegisteredPlayerToAttendances.call(db, player, 3, LINK)).resolves.toBeUndefined();
    expect(db.addPlayerToAttendancesByDate).toHaveBeenCalledWith(player, 3, LINK);
  });

  it('keeps reporting failures when a lead adds someone', async () => {
    const db = { addPlayerToAttendancesByDate: vi.fn().mockRejectedValue(new Error('denied')) };
    await expect(proto.addRegisteredPlayerToAttendances.call(db, player, 3)).rejects.toThrow('denied');
  });
});
