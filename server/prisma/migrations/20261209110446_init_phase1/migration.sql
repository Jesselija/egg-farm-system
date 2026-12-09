-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('OWNER', 'MANAGER', 'WORKER');

-- CreateEnum
CREATE TYPE "flock_stage" AS ENUM ('REARING', 'LAYING', 'CLOSED');

-- CreateEnum
CREATE TYPE "collection_session" AS ENUM ('MORNING', 'EVENING');

-- CreateEnum
CREATE TYPE "mortality_type" AS ENUM ('DEATH', 'CULL');

-- CreateEnum
CREATE TYPE "mortality_cause" AS ENUM ('DISEASE', 'HEAT', 'PREDATOR', 'INJURY', 'UNKNOWN', 'OTHER');

-- CreateEnum
CREATE TYPE "health_type" AS ENUM ('VACCINATION', 'TREATMENT', 'OBSERVATION', 'VET_VISIT');

-- CreateEnum
CREATE TYPE "health_method" AS ENUM ('DRINKING_WATER', 'INJECTION', 'EYE_DROP', 'SPRAY', 'FEED', 'OTHER');

-- CreateEnum
CREATE TYPE "conflict_status" AS ENUM ('PENDING', 'KEPT_EXISTING', 'REPLACED');

-- CreateTable
CREATE TABLE "farms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'UGX',
    "eggs_per_tray" SMALLINT NOT NULL DEFAULT 30,
    "timezone" VARCHAR(40) NOT NULL DEFAULT 'Africa/Kampala',
    "default_language" VARCHAR(10) NOT NULL DEFAULT 'en',
    "feed_tracking_enabled" BOOLEAN NOT NULL DEFAULT false,
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "farms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "full_name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "pin_hash" VARCHAR(100) NOT NULL,
    "role" "user_role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "must_change_pin" BOOLEAN NOT NULL DEFAULT true,
    "language" VARCHAR(10) NOT NULL DEFAULT 'en',
    "last_login_at" TIMESTAMPTZ(3),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "device_id" VARCHAR(64) NOT NULL,
    "user_agent" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "revoked_at" TIMESTAMPTZ(3),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "login_attempts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone" VARCHAR(16) NOT NULL,
    "ip_address" VARCHAR(45),
    "succeeded" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "houses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "capacity" INTEGER,
    "notes" TEXT,
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "houses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "flocks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "house_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "breed" VARCHAR(80),
    "source" VARCHAR(120),
    "placement_date" DATE NOT NULL,
    "age_at_placement_weeks" SMALLINT NOT NULL DEFAULT 0,
    "initial_count" INTEGER NOT NULL,
    "stage" "flock_stage" NOT NULL DEFAULT 'REARING',
    "stage_changed_at" TIMESTAMPTZ(3),
    "closed_reason" VARCHAR(200),
    "notes" TEXT,
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "flocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "egg_collections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "flock_id" UUID NOT NULL,
    "collection_date" DATE NOT NULL,
    "session" "collection_session" NOT NULL,
    "healthy_eggs" INTEGER NOT NULL DEFAULT 0,
    "damaged_eggs" INTEGER NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "egg_collections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mortality_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "flock_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "count" INTEGER NOT NULL,
    "type" "mortality_type" NOT NULL,
    "cause" "mortality_cause" NOT NULL,
    "notes" VARCHAR(500),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "mortality_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "flock_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "type" "health_type" NOT NULL,
    "product" VARCHAR(120),
    "dose" VARCHAR(60),
    "method" "health_method",
    "withdrawal_until" DATE,
    "notes" VARCHAR(1000),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "health_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feed_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "feed_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feed_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "flock_id" UUID NOT NULL,
    "feed_type_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "quantity_kg" DECIMAL(8,1) NOT NULL,
    "notes" VARCHAR(500),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "feed_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record_corrections" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "entity" VARCHAR(40) NOT NULL,
    "record_id" UUID NOT NULL,
    "action" VARCHAR(10) NOT NULL,
    "old_values" JSONB NOT NULL,
    "new_values" JSONB,
    "reason" VARCHAR(500) NOT NULL,
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "record_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_conflicts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "farm_id" UUID NOT NULL,
    "entity" VARCHAR(40) NOT NULL,
    "incoming_record_id" UUID NOT NULL,
    "existing_record_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "reason" VARCHAR(60) NOT NULL,
    "status" "conflict_status" NOT NULL DEFAULT 'PENDING',
    "resolved_by" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "sync_seq" BIGINT NOT NULL DEFAULT 0,
    "device_id" VARCHAR(64),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sync_conflicts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sync_cursors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "device_id" VARCHAR(64) NOT NULL,
    "last_pulled_seq" BIGINT NOT NULL DEFAULT 0,
    "last_synced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "sync_cursors_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "farms_sync_seq_idx" ON "farms"("sync_seq");

-- CreateIndex
CREATE INDEX "users_farm_id_sync_seq_idx" ON "users"("farm_id", "sync_seq");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_active_key" ON "users"("phone") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_replaced_by_id_key" ON "refresh_tokens"("replaced_by_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "login_attempts_phone_created_at_idx" ON "login_attempts"("phone", "created_at");

-- CreateIndex
CREATE INDEX "houses_farm_id_sync_seq_idx" ON "houses"("farm_id", "sync_seq");

-- CreateIndex
CREATE UNIQUE INDEX "houses_farm_name_active_key" ON "houses"("farm_id", "name") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "flocks_farm_id_sync_seq_idx" ON "flocks"("farm_id", "sync_seq");

-- CreateIndex
CREATE INDEX "flocks_farm_id_stage_idx" ON "flocks"("farm_id", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "flocks_farm_code_active_key" ON "flocks"("farm_id", "code") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "egg_collections_farm_id_collection_date_idx" ON "egg_collections"("farm_id", "collection_date");

-- CreateIndex
CREATE INDEX "egg_collections_farm_id_sync_seq_idx" ON "egg_collections"("farm_id", "sync_seq");

-- CreateIndex
CREATE UNIQUE INDEX "egg_collections_flock_date_session_active_key" ON "egg_collections"("flock_id", "collection_date", "session") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "mortality_logs_flock_id_log_date_idx" ON "mortality_logs"("flock_id", "log_date");

-- CreateIndex
CREATE INDEX "mortality_logs_farm_id_sync_seq_idx" ON "mortality_logs"("farm_id", "sync_seq");

-- CreateIndex
CREATE INDEX "health_logs_flock_id_log_date_idx" ON "health_logs"("flock_id", "log_date");

-- CreateIndex
CREATE INDEX "health_logs_farm_id_sync_seq_idx" ON "health_logs"("farm_id", "sync_seq");

-- CreateIndex
CREATE INDEX "feed_types_farm_id_sync_seq_idx" ON "feed_types"("farm_id", "sync_seq");

-- CreateIndex
CREATE UNIQUE INDEX "feed_types_farm_name_active_key" ON "feed_types"("farm_id", "name") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "feed_logs_flock_id_log_date_idx" ON "feed_logs"("flock_id", "log_date");

-- CreateIndex
CREATE INDEX "feed_logs_farm_id_sync_seq_idx" ON "feed_logs"("farm_id", "sync_seq");

-- CreateIndex
CREATE INDEX "record_corrections_entity_record_id_idx" ON "record_corrections"("entity", "record_id");

-- CreateIndex
CREATE INDEX "record_corrections_farm_id_sync_seq_idx" ON "record_corrections"("farm_id", "sync_seq");

-- CreateIndex
CREATE INDEX "sync_conflicts_farm_id_status_idx" ON "sync_conflicts"("farm_id", "status");

-- CreateIndex
CREATE INDEX "sync_conflicts_farm_id_sync_seq_idx" ON "sync_conflicts"("farm_id", "sync_seq");

-- CreateIndex
CREATE UNIQUE INDEX "sync_conflicts_incoming_record_key" ON "sync_conflicts"("incoming_record_id");

-- CreateIndex
CREATE UNIQUE INDEX "sync_cursors_user_id_device_id_key" ON "sync_cursors"("user_id", "device_id");

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_tokens"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "login_attempts" ADD CONSTRAINT "login_attempts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "houses" ADD CONSTRAINT "houses_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "houses" ADD CONSTRAINT "houses_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_house_id_fkey" FOREIGN KEY ("house_id") REFERENCES "houses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "egg_collections" ADD CONSTRAINT "egg_collections_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "egg_collections" ADD CONSTRAINT "egg_collections_flock_id_fkey" FOREIGN KEY ("flock_id") REFERENCES "flocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "egg_collections" ADD CONSTRAINT "egg_collections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mortality_logs" ADD CONSTRAINT "mortality_logs_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mortality_logs" ADD CONSTRAINT "mortality_logs_flock_id_fkey" FOREIGN KEY ("flock_id") REFERENCES "flocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mortality_logs" ADD CONSTRAINT "mortality_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_flock_id_fkey" FOREIGN KEY ("flock_id") REFERENCES "flocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_logs" ADD CONSTRAINT "health_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_types" ADD CONSTRAINT "feed_types_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_types" ADD CONSTRAINT "feed_types_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_logs" ADD CONSTRAINT "feed_logs_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_logs" ADD CONSTRAINT "feed_logs_flock_id_fkey" FOREIGN KEY ("flock_id") REFERENCES "flocks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_logs" ADD CONSTRAINT "feed_logs_feed_type_id_fkey" FOREIGN KEY ("feed_type_id") REFERENCES "feed_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feed_logs" ADD CONSTRAINT "feed_logs_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_corrections" ADD CONSTRAINT "record_corrections_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_corrections" ADD CONSTRAINT "record_corrections_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_cursors" ADD CONSTRAINT "sync_cursors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sync_cursors" ADD CONSTRAINT "sync_cursors_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =============================================================================
-- Hand-written SQL (Prisma cannot express these). See design doc section 3.16.
-- =============================================================================

-- 1. One database-wide counter for sync. Every insert/update on a synced table
--    takes the next number, so phones can ask for "changes after number X".
CREATE SEQUENCE "global_sync_seq" AS BIGINT START WITH 1 INCREMENT BY 1;

-- 2a. Synced tables: set sync_seq and updated_at on every insert and update.
--     clock_timestamp() (real time, not transaction start time) is used so the
--     pull rule "only rows older than 10 seconds" is accurate.
CREATE FUNCTION "set_sync_fields"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."updated_at" := clock_timestamp();
  NEW."sync_seq" := nextval('global_sync_seq');
  RETURN NEW;
END;
$$;

-- 2b. Non-synced tables: only keep updated_at current.
CREATE FUNCTION "set_updated_at"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."updated_at" := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE TRIGGER "farms_sync" BEFORE INSERT OR UPDATE ON "farms" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "users_sync" BEFORE INSERT OR UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "houses_sync" BEFORE INSERT OR UPDATE ON "houses" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "flocks_sync" BEFORE INSERT OR UPDATE ON "flocks" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "egg_collections_sync" BEFORE INSERT OR UPDATE ON "egg_collections" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "mortality_logs_sync" BEFORE INSERT OR UPDATE ON "mortality_logs" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "health_logs_sync" BEFORE INSERT OR UPDATE ON "health_logs" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "feed_types_sync" BEFORE INSERT OR UPDATE ON "feed_types" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "feed_logs_sync" BEFORE INSERT OR UPDATE ON "feed_logs" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "record_corrections_sync" BEFORE INSERT ON "record_corrections" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();
CREATE TRIGGER "sync_conflicts_sync" BEFORE INSERT OR UPDATE ON "sync_conflicts" FOR EACH ROW EXECUTE FUNCTION "set_sync_fields"();

CREATE TRIGGER "refresh_tokens_updated_at" BEFORE UPDATE ON "refresh_tokens" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
CREATE TRIGGER "login_attempts_updated_at" BEFORE UPDATE ON "login_attempts" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();
CREATE TRIGGER "sync_cursors_updated_at" BEFORE UPDATE ON "sync_cursors" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();

-- 3. record_corrections is append-only: the database itself refuses any change
--    or removal, so correction history cannot be falsified through the app.
CREATE FUNCTION "forbid_change"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "record_corrections_append_only" BEFORE UPDATE OR DELETE ON "record_corrections" FOR EACH ROW EXECUTE FUNCTION "forbid_change"();

-- 4. CHECK constraints: basic rules enforced by the database as a last line of defence.
ALTER TABLE "farms" ADD CONSTRAINT "farms_eggs_per_tray_check" CHECK ("eggs_per_tray" > 0);
ALTER TABLE "users" ADD CONSTRAINT "users_phone_format_check" CHECK ("phone" ~ '^\+2567[0-9]{8}$');
ALTER TABLE "houses" ADD CONSTRAINT "houses_capacity_check" CHECK ("capacity" IS NULL OR "capacity" > 0);
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_initial_count_check" CHECK ("initial_count" > 0);
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_age_check" CHECK ("age_at_placement_weeks" BETWEEN 0 AND 120);
ALTER TABLE "flocks" ADD CONSTRAINT "flocks_closed_reason_check" CHECK ("stage" <> 'CLOSED' OR "closed_reason" IS NOT NULL);
ALTER TABLE "egg_collections" ADD CONSTRAINT "egg_collections_healthy_check" CHECK ("healthy_eggs" >= 0);
ALTER TABLE "egg_collections" ADD CONSTRAINT "egg_collections_damaged_check" CHECK ("damaged_eggs" >= 0);
ALTER TABLE "mortality_logs" ADD CONSTRAINT "mortality_logs_count_check" CHECK ("count" > 0);
ALTER TABLE "feed_logs" ADD CONSTRAINT "feed_logs_quantity_check" CHECK ("quantity_kg" > 0);
ALTER TABLE "record_corrections" ADD CONSTRAINT "record_corrections_action_check" CHECK ("action" IN ('UPDATE', 'DELETE'));
ALTER TABLE "record_corrections" ADD CONSTRAINT "record_corrections_reason_check" CHECK (char_length("reason") >= 5);
