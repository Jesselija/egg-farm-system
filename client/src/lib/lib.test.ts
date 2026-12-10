import { describe, expect, it } from 'vitest';
import { redirectFor } from '../auth/redirect';
import type { StoredUser } from '../auth/session';
import { t } from '../i18n';
import { addDays, ageInWeeks, daysBetween, sessionForNow, todayInFarmTz } from './dates';
import { formatBirds, formatShortDate, formatTrays, fromTrays, toTrays } from './format';
import { typeCount, typeKg } from './keys';
import { canManage, sortUsers, type FarmUser } from '../data/users';
import { showInstallCard, type InstallState } from './install';
import {
  checkNewPin,
  formatPhoneInput,
  generatePin,
  isWeakPin,
  normalizeUgPhone,
} from './validation';

describe('text (i18n)', () => {
  it('fills in values with thousands separators', () => {
    expect(t('common.eggs', { count: 1574 })).toBe('1,574 eggs');
  });

  it('picks singular or plural', () => {
    expect(t('common.birds', { count: 1 })).toBe('1 bird');
    expect(t('common.birds', { count: 2 })).toBe('2 birds');
  });

  it('shows the key for unknown text so it is easy to spot', () => {
    expect(t('nothing.here')).toBe('nothing.here');
  });
});

describe('trays', () => {
  it('splits eggs into trays of 30 and back', () => {
    expect(toTrays(1574, 30)).toEqual({ trays: 52, loose: 14 });
    expect(fromTrays(52, 14, 30)).toBe(1574);
  });

  it('formats trays the way the farm counts', () => {
    expect(formatTrays(1574, 30)).toBe('52 trays + 14');
    expect(formatTrays(60, 30)).toBe('2 trays');
    expect(formatTrays(30, 30)).toBe('1 tray');
    expect(formatTrays(14, 30)).toBe('14 eggs');
    expect(formatBirds(1700)).toBe('1,700 birds');
  });
});

describe('dates', () => {
  it('uses farm time (Kampala, UTC+3)', () => {
    expect(todayInFarmTz(new Date('2026-12-09T22:30:00Z'))).toBe('2026-12-10');
    expect(sessionForNow(new Date('2026-12-09T08:59:00Z'))).toBe('MORNING');
    expect(sessionForNow(new Date('2026-12-09T09:00:00Z'))).toBe('EVENING');
  });

  it('counts days and weeks', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(daysBetween('2026-12-09', '2026-12-01')).toBe(8);
    expect(ageInWeeks('2026-10-01', 18, '2026-12-09')).toBe(27);
  });

  it('says Today and Yesterday', () => {
    expect(formatShortDate('2026-12-09', '2026-12-09')).toBe('Today');
    expect(formatShortDate('2026-12-08', '2026-12-09')).toBe('Yesterday');
    expect(formatShortDate('2026-12-01', '2026-12-09')).toMatch(/01 Dec/);
  });
});

describe('phone and PIN rules (same as the server)', () => {
  it('accepts every common Ugandan format', () => {
    for (const input of [
      '0772123456',
      '0772 123 456',
      '+256772123456',
      '256772123456',
      '772123456',
    ]) {
      expect(normalizeUgPhone(input)).toBe('+256772123456');
    }
    expect(normalizeUgPhone('0412123456')).toBeNull();
    expect(normalizeUgPhone('077212345')).toBeNull();
  });

  it('spaces the number while it is typed', () => {
    expect(formatPhoneInput('0772123456')).toBe('0772 123 456');
    expect(formatPhoneInput('077')).toBe('077');
  });

  it('accepts 4-number PINs and refuses easy ones', () => {
    expect(checkNewPin('4829')).toBeNull();
    expect(checkNewPin('1059')).toBeNull();
    expect(checkNewPin('482')).toBe('format');
    expect(checkNewPin('48291')).toBe('format');
    for (const easy of ['1111', '0000', '1234', '2345', '9876', '3210']) {
      expect(checkNewPin(easy)).toBe('weak');
    }
  });
});

describe('which screen each login state may see', () => {
  const user = { mustChangePin: false } as StoredUser;

  it('sends people to setup, login or change PIN first', () => {
    expect(redirectFor({ status: 'needsSetup' }, '/')).toBe('/setup');
    expect(redirectFor({ status: 'loggedOut' }, '/flocks')).toBe('/login');
    expect(redirectFor({ status: 'loggedIn', user: { ...user, mustChangePin: true } }, '/')).toBe(
      '/change-pin',
    );
  });

  it('keeps logged-in people away from login and setup', () => {
    expect(redirectFor({ status: 'loggedIn', user }, '/login')).toBe('/');
    expect(redirectFor({ status: 'loggedIn', user }, '/flocks')).toBeNull();
  });
});

describe('number pad typing', () => {
  it('builds whole numbers without leading zeros or too many digits', () => {
    expect(typeCount('', '0')).toBe('0');
    expect(typeCount('0', '5')).toBe('5');
    expect(typeCount('52', '1')).toBe('521');
    expect(typeCount('123456', '7')).toBe('123456');
  });

  it('builds kilograms with at most one decimal place', () => {
    expect(typeKg('', '.')).toBe('0.');
    expect(typeKg('0.', '5')).toBe('0.5');
    expect(typeKg('12.5', '5')).toBe('12.5');
    expect(typeKg('12.5', '.')).toBe('12.5');
    expect(typeKg('025', '0')).toBe('250');
  });
});

describe('temporary PINs', () => {
  it('generates 4 digits that are never easy to guess', () => {
    for (let i = 0; i < 500; i += 1) {
      const pin = generatePin();
      expect(pin).toMatch(/^\d{4}$/);
      expect(isWeakPin(pin)).toBe(false);
    }
  });
});

describe('who can manage which user (same as the server)', () => {
  const user = (id: string, role: FarmUser['role'], isActive = true): FarmUser => ({
    id,
    fullName: id,
    phone: '+256772000000',
    role,
    isActive,
    mustChangePin: false,
    language: 'en',
    lastLoginAt: null,
    lastSyncedAt: null,
    createdAt: '',
  });

  it('lets the owner manage managers and workers, but not themself', () => {
    const owner = { id: 'o', role: 'OWNER' as const };
    expect(canManage(owner, user('m', 'MANAGER'))).toBe(true);
    expect(canManage(owner, user('w', 'WORKER'))).toBe(true);
    expect(canManage(owner, user('o', 'OWNER'))).toBe(false);
  });

  it('lets a manager manage workers only', () => {
    const manager = { id: 'm', role: 'MANAGER' as const };
    expect(canManage(manager, user('w', 'WORKER'))).toBe(true);
    expect(canManage(manager, user('m2', 'MANAGER'))).toBe(false);
    expect(canManage(manager, user('o', 'OWNER'))).toBe(false);
    expect(canManage(manager, user('m', 'MANAGER'))).toBe(false);
  });

  it('lists active people first, owner then managers then workers', () => {
    const sorted = sortUsers([
      user('Zed', 'WORKER', false),
      user('Bob', 'WORKER'),
      user('Ann', 'MANAGER'),
      user('Own', 'OWNER'),
    ]);
    expect(sorted.map((u) => u.id)).toEqual(['Own', 'Ann', 'Bob', 'Zed']);
  });
});

describe('install card', () => {
  const base: InstallState = {
    canPrompt: true,
    installed: false,
    ios: false,
    visits: 2,
    dismissals: 0,
  };

  it('shows from the second visit when the phone can install', () => {
    expect(showInstallCard(base)).toBe(true);
    expect(showInstallCard({ ...base, visits: 1 })).toBe(false);
  });

  it('shows the steps on iPhone, where there is no install dialog', () => {
    expect(showInstallCard({ ...base, canPrompt: false, ios: true })).toBe(true);
    expect(showInstallCard({ ...base, canPrompt: false, ios: false })).toBe(false);
  });

  it('stops once installed or closed twice', () => {
    expect(showInstallCard({ ...base, installed: true })).toBe(false);
    expect(showInstallCard({ ...base, dismissals: 1 })).toBe(true);
    expect(showInstallCard({ ...base, dismissals: 2 })).toBe(false);
  });
});
