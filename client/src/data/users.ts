import { useCallback, useEffect, useState } from 'react';
import { http } from '../api/client';
import type { Role } from '../db/types';
import { syncAfterSettle } from '../sync/engine';
import { useSyncStatus } from '../sync/status';

/**
 * Farm users (UI design S-23 / S-24). The list comes from the server, since phones
 * keep only names and roles (never phone numbers or login details), so these
 * screens need internet.
 */
export interface FarmUser {
  id: string;
  fullName: string;
  phone: string;
  role: Role;
  isActive: boolean;
  mustChangePin: boolean;
  language: string;
  lastLoginAt: string | null;
  lastSyncedAt: string | null;
  createdAt: string;
}

export interface NewUser {
  fullName: string;
  phone: string;
  role: 'MANAGER' | 'WORKER';
  temporaryPin: string;
}

export type UserChanges = Partial<{
  fullName: string;
  role: 'MANAGER' | 'WORKER';
  isActive: boolean;
}>;

export function fetchUsers(): Promise<FarmUser[]> {
  return http.get<FarmUser[]>('/users?includeInactive=true');
}

/** Names on other phones update at their next sync; this phone pulls once settled. */
export async function createUser(input: NewUser): Promise<void> {
  await http.post('/users', input);
  syncAfterSettle();
}

export async function updateUser(id: string, changes: UserChanges): Promise<void> {
  await http.patch(`/users/${id}`, changes);
  syncAfterSettle();
}

export async function resetPin(id: string, temporaryPin: string): Promise<void> {
  await http.post(`/users/${id}/reset-pin`, { temporaryPin });
}

/** Active users first (owner, managers, workers), then inactive ones; by name within each. */
const roleOrder: Record<Role, number> = { OWNER: 0, MANAGER: 1, WORKER: 2 };
export function sortUsers(users: FarmUser[]): FarmUser[] {
  return [...users].sort(
    (a, b) =>
      Number(b.isActive) - Number(a.isActive) ||
      roleOrder[a.role] - roleOrder[b.role] ||
      a.fullName.localeCompare(b.fullName),
  );
}

/** What the logged-in person may do to `target` (same rules as the server). */
export function canManage(actor: { id: string; role: Role }, target: FarmUser): boolean {
  if (target.id === actor.id || target.role === 'OWNER') return false;
  if (actor.role === 'OWNER') return true;
  return actor.role === 'MANAGER' && target.role === 'WORKER';
}

/**
 * Loads the users list while online, again when the connection comes back, and on
 * `reload()`. `users` is undefined while loading.
 */
export function useFarmUsers() {
  const { online } = useSyncStatus();
  const [users, setUsers] = useState<FarmUser[] | undefined>();
  const [error, setError] = useState<unknown>(null);

  const reload = useCallback(async () => {
    try {
      setUsers(sortUsers(await fetchUsers()));
      setError(null);
    } catch (caught) {
      setError(caught);
    }
  }, []);

  useEffect(() => {
    if (online) void reload();
  }, [online, reload]);

  return { users, error, online, reload };
}
