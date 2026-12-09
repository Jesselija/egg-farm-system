import type { Farm, User } from '../../generated/prisma/client.js';
import { prisma } from '../../core/db.js';
import { AppError } from '../../core/errors.js';
import { hashPin } from '../../core/pin.js';
import { createSession, type Session } from '../auth/auth.service.js';
import type { SetupBody } from './setup.schemas.js';

/** Feed types every new farm starts with (FR-7.3). */
export const DEFAULT_FEED_TYPES = ['Chick Mash', 'Growers Mash', 'Layers Mash'] as const;

/** Any fixed number: makes two setup requests at the same moment run one after the other. */
const SETUP_LOCK_KEY = 4242;

/** True until the first owner account exists (FR-1.1). */
export async function needsSetup(): Promise<boolean> {
  const owner = await prisma.user.findFirst({
    where: { role: 'OWNER', deletedAt: null },
    select: { id: true },
  });
  return owner === null;
}

/**
 * One-time setup: creates the farm, the owner and the default feed types, then logs
 * the owner in. Refuses once an owner exists.
 */
export async function runSetup(
  input: SetupBody,
  userAgent: string | null,
): Promise<{ session: Session; user: User; farm: Farm }> {
  const pinHash = await hashPin(input.owner.pin);

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SETUP_LOCK_KEY})`;

    const existingOwner = await tx.user.findFirst({
      where: { role: 'OWNER', deletedAt: null },
      select: { id: true },
    });
    if (existingOwner) {
      throw new AppError('SETUP_ALREADY_DONE', 'This farm is already set up.');
    }

    const farm = await tx.farm.create({
      data: { name: input.farm.name, deviceId: input.deviceId },
    });

    const owner = await tx.user.create({
      data: {
        farmId: farm.id,
        fullName: input.owner.fullName,
        phone: input.owner.phone,
        pinHash,
        role: 'OWNER',
        mustChangePin: false,
        lastLoginAt: new Date(),
        deviceId: input.deviceId,
      },
    });

    const updatedFarm = await tx.farm.update({
      where: { id: farm.id },
      data: { createdById: owner.id },
    });

    await tx.feedType.createMany({
      data: DEFAULT_FEED_TYPES.map((name) => ({
        farmId: farm.id,
        name,
        createdById: owner.id,
        deviceId: input.deviceId,
      })),
    });

    const session = await createSession(tx, owner, input.deviceId, userAgent);
    return { session, user: owner, farm: updatedFarm };
  });
}
