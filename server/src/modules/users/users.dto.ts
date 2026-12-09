import type { User } from '../../generated/prisma/client.js';

/** The logged-in user's own profile, as sent to the phone. Never includes the PIN hash. */
export interface UserDto {
  id: string;
  fullName: string;
  phone: string;
  role: User['role'];
  isActive: boolean;
  mustChangePin: boolean;
  language: string;
  lastLoginAt: string | null;
}

export function toUserDto(user: User): UserDto {
  return {
    id: user.id,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    mustChangePin: user.mustChangePin,
    language: user.language,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
  };
}

/** A user as shown on the owner/manager Users screen (adds when their phone last synced). */
export interface UserListItemDto extends UserDto {
  lastSyncedAt: string | null;
  createdAt: string;
}

export function toUserListItemDto(user: User, lastSyncedAt: Date | null): UserListItemDto {
  return {
    ...toUserDto(user),
    lastSyncedAt: lastSyncedAt ? lastSyncedAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
