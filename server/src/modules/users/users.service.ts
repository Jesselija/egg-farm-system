import type { User } from '../../generated/prisma/client.js';
import type { AuthContext } from '../../core/auth.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { hashPin } from '../../core/pin.js';
import { isUniqueViolation } from '../../core/prisma-errors.js';
import type { CreateUserBody, ResetPinBody, UpdateUserBody } from './users.schemas.js';

const forbidden = (message: string) => new AppError('FORBIDDEN', message);

/** Users of the farm, with the time each one's phone last synced. */
export async function listUsers(
  farmId: string,
  includeInactive: boolean,
): Promise<Array<{ user: User; lastSyncedAt: Date | null }>> {
  const users = await prisma.user.findMany({
    where: { farmId, deletedAt: null, ...(includeInactive ? {} : { isActive: true }) },
    orderBy: [{ role: 'asc' }, { fullName: 'asc' }],
  });
  const syncs = await prisma.syncCursor.groupBy({
    by: ['userId'],
    where: { userId: { in: users.map((u) => u.id) } },
    _max: { lastSyncedAt: true },
  });
  const lastSyncByUser = new Map(syncs.map((s) => [s.userId, s._max.lastSyncedAt]));
  return users.map((user) => ({ user, lastSyncedAt: lastSyncByUser.get(user.id) ?? null }));
}

async function findFarmUser(farmId: string, userId: string): Promise<User> {
  const user = await prisma.user.findFirst({ where: { id: userId, farmId, deletedAt: null } });
  if (!user) throw new AppError('NOT_FOUND', 'User not found.');
  return user;
}

/**
 * Who may manage whom (permission table in the requirements, section 3):
 * - nobody manages the owner or themselves through this screen;
 * - the owner manages managers and workers;
 * - a manager manages workers only.
 */
function assertCanManage(actor: AuthContext, target: User): void {
  if (target.id === actor.userId) {
    throw forbidden('Use your profile to change your own account.');
  }
  if (target.role === 'OWNER') {
    throw forbidden('The owner account cannot be changed here.');
  }
  if (actor.role === 'MANAGER' && target.role !== 'WORKER') {
    throw forbidden('Managers can only manage workers.');
  }
}

function assertCanAssignRole(actor: AuthContext, role: CreateUserBody['role']): void {
  if (actor.role === 'MANAGER' && role !== 'WORKER') {
    throw forbidden('Managers can only add workers.');
  }
}

/** FR-1.4: owner adds managers or workers; a manager adds workers. */
export async function createUser(actor: AuthContext, input: CreateUserBody): Promise<User> {
  assertCanAssignRole(actor, input.role);

  const existing = await prisma.user.findFirst({
    where: { phone: input.phone, deletedAt: null },
    select: { id: true },
  });
  if (existing) {
    throw new AppError('ALREADY_EXISTS', 'This phone number is already used by another account.');
  }

  try {
    return await prisma.user.create({
      data: {
        farmId: actor.farmId,
        fullName: input.fullName,
        phone: input.phone,
        role: input.role,
        pinHash: await hashPin(input.temporaryPin),
        mustChangePin: true,
        createdById: actor.userId,
        deviceId: actor.deviceId,
      },
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new AppError('ALREADY_EXISTS', 'This phone number is already used by another account.');
    }
    throw error;
  }
}

/** Change name, role or active status. Deactivating logs the user out everywhere (FR-1.6). */
export async function updateUser(
  actor: AuthContext,
  userId: string,
  input: UpdateUserBody,
): Promise<User> {
  const target = await findFarmUser(actor.farmId, userId);
  assertCanManage(actor, target);
  if (input.role) assertCanAssignRole(actor, input.role);

  const now = new Date();
  const [updated] = await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: { ...input, deviceId: actor.deviceId },
    }),
    ...(input.isActive === false
      ? [
          prisma.refreshToken.updateMany({
            where: { userId: target.id, revokedAt: null },
            data: { revokedAt: now },
          }),
        ]
      : []),
  ]);
  return updated;
}

/** Sets a new temporary PIN; the user must change it at next login and is logged out now. */
export async function resetPin(
  actor: AuthContext,
  userId: string,
  input: ResetPinBody,
): Promise<void> {
  const target = await findFarmUser(actor.farmId, userId);
  assertCanManage(actor, target);

  const pinHash = await hashPin(input.temporaryPin);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: { pinHash, mustChangePin: true, deviceId: actor.deviceId },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);
}
