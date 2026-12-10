/**
 * Shapes of the records the phone stores. They match the JSON the server sends
 * (see server/src/modules/*\/*.dto.ts), so rows from sync pull are stored as they are.
 */

export type Role = 'OWNER' | 'MANAGER' | 'WORKER';
export type FlockStage = 'REARING' | 'LAYING' | 'CLOSED';
export type Session = 'MORNING' | 'EVENING';
export type MortalityType = 'DEATH' | 'CULL';
export type MortalityCause = 'DISEASE' | 'HEAT' | 'PREDATOR' | 'INJURY' | 'UNKNOWN' | 'OTHER';
export type HealthType = 'VACCINATION' | 'TREATMENT' | 'OBSERVATION' | 'VET_VISIT';
export type HealthMethod = 'DRINKING_WATER' | 'INJECTION' | 'EYE_DROP' | 'SPRAY' | 'FEED' | 'OTHER';
export type ConflictStatus = 'PENDING' | 'KEPT_EXISTING' | 'REPLACED';

export interface Farm {
  id: string;
  name: string;
  currency: string;
  eggsPerTray: number;
  timezone: string;
  defaultLanguage: string;
  feedTrackingEnabled: boolean;
  updatedAt?: string;
}

/** A team member as other phones see them (no phone numbers or PINs). */
export interface TeamMember {
  id: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  updatedAt: string;
  deletedAt: string | null;
}

/** The logged-in user (from login, setup and /auth/me). */
export interface CurrentUser {
  id: string;
  fullName: string;
  phone: string;
  role: Role;
  isActive: boolean;
  mustChangePin: boolean;
  language: string;
  lastLoginAt: string | null;
}

export interface House {
  id: string;
  name: string;
  capacity: number | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Flock {
  id: string;
  houseId: string;
  code: string;
  breed: string | null;
  source: string | null;
  placementDate: string;
  ageAtPlacementWeeks: number;
  initialCount: number;
  stage: FlockStage;
  stageChangedAt: string | null;
  closedReason: string | null;
  notes: string | null;
  /** Live birds when the server sent this flock (already counts every synced death). */
  liveCount: number;
  /** Age in weeks when sent; the phone recalculates it each day. */
  ageWeeks: number;
  /** Egg-withdrawal end date in force when sent, or null. */
  withdrawalUntil: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface FeedType {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

/** Fields every daily record has. `createdBy` etc. are filled in locally until the server's copy arrives. */
interface DailyRecordBase {
  id: string;
  flockId: string;
  notes: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface EggCollection extends DailyRecordBase {
  collectionDate: string;
  session: Session;
  healthyEggs: number;
  damagedEggs: number;
}

export interface MortalityLog extends DailyRecordBase {
  logDate: string;
  count: number;
  type: MortalityType;
  cause: MortalityCause;
}

export interface HealthLog extends DailyRecordBase {
  logDate: string;
  type: HealthType;
  product: string | null;
  dose: string | null;
  method: HealthMethod | null;
  withdrawalUntil: string | null;
}

export interface FeedLog extends DailyRecordBase {
  feedTypeId: string;
  logDate: string;
  quantityKg: number;
}

export interface SyncConflict {
  id: string;
  entity: string;
  reason: string;
  status: ConflictStatus;
  existingRecord: (EggCollection & { createdByName: string }) | null;
  incoming: Record<string, unknown> & { createdBy: string; createdByName: string };
  resolvedBy: string | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecordCorrection {
  id: string;
  entity: string;
  recordId: string;
  action: 'UPDATE' | 'DELETE';
  oldValues: Record<string, unknown>;
  newValues: Record<string, unknown> | null;
  reason: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
}

/** The daily records written offline and sent through sync push. */
export type SyncEntity = 'egg_collections' | 'mortality_logs' | 'health_logs' | 'feed_logs';
export type SyncOp = 'create' | 'update' | 'delete';

/** One change waiting to be sent to the server. */
export interface OutboxEntry {
  /** Auto-increment: entries are sent in the order they were made. */
  seq?: number;
  /** Sent as the push opId. */
  opId: string;
  entity: SyncEntity;
  op: SyncOp;
  recordId: string;
  /** Full record (create), id + changed fields (update) or just the id (delete). */
  record: Record<string, unknown>;
  reason?: string;
  /** For update/delete: the phone's copy before the change, put back if the change is discarded. */
  before?: Record<string, unknown>;
  /** pending = waiting to send; rejected = the server refused it (see `error`). */
  status: 'pending' | 'rejected';
  error?: { code: string; message: string };
  attempts: number;
  queuedAt: string;
  /** Who made the entry on this phone. */
  userId: string;
}

/** Small key/value settings kept on the phone. */
export interface MetaRow {
  key: string;
  value: unknown;
}
