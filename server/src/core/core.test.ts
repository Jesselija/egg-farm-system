import { describe, expect, it } from 'vitest';
import { changedFields, requireReason, snapshot } from './corrections.js';
import {
  addDays,
  dateStringSchema,
  daysBetween,
  fromDbDate,
  todayInFarmTz,
  toDbDate,
} from './dates.js';
import { normalizeUgPhone } from './phone.js';

describe('normalizeUgPhone', () => {
  it.each([
    ['0772123456', '+256772123456'],
    ['0772 123 456', '+256772123456'],
    ['+256772123456', '+256772123456'],
    ['256772123456', '+256772123456'],
    ['772123456', '+256772123456'],
    ['+256-701-555-222', '+256701555222'],
  ])('accepts %s', (input, expected) => {
    expect(normalizeUgPhone(input)).toBe(expected);
  });

  it.each(['', '12345', '0412123456', '07721234567', '+254772123456', 'abc'])(
    'rejects %s',
    (input) => {
      expect(normalizeUgPhone(input)).toBeNull();
    },
  );
});

describe('dates (East Africa Time)', () => {
  it('uses the Kampala date, not the UTC date', () => {
    // 22:30 UTC on 8 Dec is already 01:30 on 9 Dec in Kampala (UTC+3).
    expect(todayInFarmTz(new Date('2026-12-08T22:30:00Z'))).toBe('2026-12-09');
    expect(todayInFarmTz(new Date('2026-12-08T20:59:00Z'))).toBe('2026-12-08');
  });

  it('converts to and from database dates', () => {
    expect(fromDbDate(toDbDate('2026-12-09'))).toBe('2026-12-09');
  });

  it('adds days and counts days across months', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(daysBetween('2026-12-09', '2026-12-06')).toBe(3);
  });

  it('only accepts real calendar dates', () => {
    expect(dateStringSchema.safeParse('2026-12-09').success).toBe(true);
    expect(dateStringSchema.safeParse('2026-02-30').success).toBe(false);
    expect(dateStringSchema.safeParse('09/12/2026').success).toBe(false);
  });
});

describe('corrections', () => {
  it('lists only the fields that changed', () => {
    const before = {
      healthyEggs: 1574,
      damagedEggs: 9,
      notes: null,
      collectionDate: toDbDate('2026-12-09'),
    };
    const after = { healthyEggs: 1604, damagedEggs: 9, notes: null };
    expect(
      changedFields(before, after, ['healthyEggs', 'damagedEggs', 'notes', 'collectionDate']),
    ).toEqual({
      oldValues: { healthyEggs: 1574 },
      newValues: { healthyEggs: 1604 },
    });
  });

  it('snapshots dates as YYYY-MM-DD', () => {
    expect(
      snapshot({ collectionDate: toDbDate('2026-12-09'), healthyEggs: 5 }, [
        'collectionDate',
        'healthyEggs',
      ]),
    ).toEqual({
      collectionDate: '2026-12-09',
      healthyEggs: 5,
    });
  });

  it('requires a reason of at least 5 characters', () => {
    expect(() => requireReason('')).toThrow();
    expect(() => requireReason('   ab  ')).toThrow();
    expect(requireReason('  Worker miscounted  ')).toBe('Worker miscounted');
  });
});
