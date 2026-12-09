# Phase 1 — Step b: Database Design

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Awaiting approval
**Date:** 9 December 2026

This document designs the **whole database for all four phases**, as the architecture rules require. Only the **Phase 1 tables** (Section 3) will be created and migrated in Phase 1. Phase 2–4 tables (Section 5) are design only and will be built in their own phases.

---

## 1. Design Conventions

### 1.1 Standard columns on every table

| Column | Type | Rule |
|---|---|---|
| `id` | `UUID` | Primary key. For records created on phones, the **phone generates the UUID** (version 4) so a record keeps the same ID offline and online, and re-sending it never creates a duplicate. |
| `created_at` | `TIMESTAMPTZ` | Set by the server when the row is first stored. Default `now()`. |
| `updated_at` | `TIMESTAMPTZ` | Updated automatically on every change. |
| `created_by` | `UUID` → `users.id` | The user who created the record. Nullable **only** where no user exists yet (the very first farm and owner, failed login attempts). |
| `deleted_at` | `TIMESTAMPTZ` | `NULL` = active. Soft delete sets this. Rows are never hard-deleted. |

### 1.2 Extra columns on every table that syncs to phones

| Column | Type | Rule |
|---|---|---|
| `farm_id` | `UUID` → `farms.id` | Every farm-owned record carries it, so Phase 4 multi-farm support needs no table rewrites. |
| `sync_seq` | `BIGINT` | A number from one database-wide counter (`global_sync_seq`), given a new value on **every insert and update** by a database trigger. Phones ask "give me every change with `sync_seq` greater than the last one I saw". |
| `device_id` | `VARCHAR(64)` | Which phone created the record (nullable for records created on the server). Helps trace sync problems. |

### 1.3 Naming and type rules
- Table and column names: `snake_case`, tables plural (`egg_collections`).
- Fixed lists are PostgreSQL **enums** (e.g. `user_role`).
- Calendar dates (collection date, log date) are `DATE` and always mean the date in **East Africa Time**. Moments in time are `TIMESTAMPTZ` (stored in UTC).
- Egg counts: `INTEGER`, always the total number of eggs (trays are worked out for display).
- Money (Phase 2 onward): `INTEGER` whole Uganda Shillings, column names end in `_ugx`.
- Weight: `NUMERIC(8,1)` kilograms.
- "Unique while active" rules are **partial unique indexes** (`... WHERE deleted_at IS NULL`), so a soft-deleted record does not block a new one.
- `CHECK` constraints protect basic rules (no negative eggs, counts above zero) even if a bug slipped through the API.

---

## 2. Enumerations (Phase 1)

| Enum | Values |
|---|---|
| `user_role` | `OWNER`, `MANAGER`, `WORKER` |
| `flock_stage` | `REARING`, `LAYING`, `CLOSED` |
| `collection_session` | `MORNING`, `EVENING` |
| `mortality_type` | `DEATH`, `CULL` |
| `mortality_cause` | `DISEASE`, `HEAT`, `PREDATOR`, `INJURY`, `UNKNOWN`, `OTHER` |
| `health_type` | `VACCINATION`, `TREATMENT`, `OBSERVATION`, `VET_VISIT` |
| `health_method` | `DRINKING_WATER`, `INJECTION`, `EYE_DROP`, `SPRAY`, `FEED`, `OTHER` |
| `conflict_status` | `PENDING`, `KEPT_EXISTING`, `REPLACED` |

---

## 3. Phase 1 Tables (built now)

Fourteen tables. Standard columns from 1.1 are present on all of them and are not repeated below; ✔ in "Sync" means the table also has `farm_id`, `sync_seq` and `device_id` and is copied to phones.

| # | Table | Purpose | Sync |
|---|---|---|:-:|
| 1 | `farms` | The farm and its settings | ✔ (read-only on phones) |
| 2 | `users` | People who log in | ✔ (names and roles only, never PIN hashes) |
| 3 | `refresh_tokens` | Long-lived logins per phone, revocable | — |
| 4 | `login_attempts` | Wrong-PIN tracking for lockout | — |
| 5 | `houses` | Houses / pens | ✔ |
| 6 | `flocks` ★ | Batches of birds — the central entity | ✔ |
| 7 | `egg_collections` | Morning / evening egg counts | ✔ |
| 8 | `mortality_logs` | Deaths and culls | ✔ |
| 9 | `health_logs` | Vaccinations, treatments, observations | ✔ |
| 10 | `feed_types` | Feed pick list | ✔ |
| 11 | `feed_logs` | Feed given (optional module) | ✔ |
| 12 | `record_corrections` | Permanent history of every manager/owner correction or deletion | ✔ (managers/owner only) |
| 13 | `sync_conflicts` | Offline entries that clashed, waiting for manager review | ✔ (managers/owner only) |
| 14 | `sync_cursors` | Last sync position of each phone | — |

### 3.1 `farms`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `name` | `VARCHAR(120)` | No | | |
| `currency` | `CHAR(3)` | No | `'UGX'` | |
| `eggs_per_tray` | `SMALLINT` | No | `30` | CHECK `> 0` |
| `timezone` | `VARCHAR(40)` | No | `'Africa/Kampala'` | |
| `default_language` | `VARCHAR(10)` | No | `'en'` | |
| `feed_tracking_enabled` | `BOOLEAN` | No | `false` | Owner switch (FR-7.1) |

`created_by` is nullable here (the farm is created before its owner). `farm_id` is not applicable (this *is* the farm).

### 3.2 `users`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `farm_id` | `UUID` | No | | → `farms.id` |
| `full_name` | `VARCHAR(120)` | No | | |
| `phone` | `VARCHAR(16)` | No | | Stored as `+2567XXXXXXXX`. Unique while active. |
| `pin_hash` | `VARCHAR(100)` | No | | bcrypt hash. Never sent to phones. |
| `role` | `user_role` | No | | |
| `is_active` | `BOOLEAN` | No | `true` | `false` = deactivated (FR-1.6) |
| `must_change_pin` | `BOOLEAN` | No | `true` | Forces PIN change at first login (FR-1.5) |
| `language` | `VARCHAR(10)` | No | `'en'` | FR-9.3 |
| `last_login_at` | `TIMESTAMPTZ` | Yes | | |

`created_by` is nullable only for the first owner.

### 3.3 `refresh_tokens`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `user_id` | `UUID` | No | → `users.id` |
| `token_hash` | `CHAR(64)` | No | SHA-256 of the token; the token itself is never stored. Unique. |
| `device_id` | `VARCHAR(64)` | No | Which phone holds it |
| `user_agent` | `VARCHAR(255)` | Yes | Phone/browser description |
| `expires_at` | `TIMESTAMPTZ` | No | 30 days after issue |
| `revoked_at` | `TIMESTAMPTZ` | Yes | Set on logout, deactivation, or when rotated |
| `replaced_by_id` | `UUID` | Yes | → `refresh_tokens.id`. Each refresh issues a new token and revokes the old (rotation); reuse of a revoked token revokes the whole chain. |

### 3.4 `login_attempts`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `phone` | `VARCHAR(16)` | No | As typed, normalised |
| `ip_address` | `VARCHAR(45)` | Yes | IPv4 or IPv6 |
| `succeeded` | `BOOLEAN` | No | |

Lockout rule (FR-1.7): 5 rows with `succeeded = false` for a phone in the last 15 minutes → block. `created_by` is the user if the phone matched one, otherwise `NULL`. Rows older than 30 days may be soft-deleted by a cleanup job.

### 3.5 `houses`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `name` | `VARCHAR(60)` | No | Unique per farm while active |
| `capacity` | `INTEGER` | Yes | CHECK `> 0` |
| `notes` | `TEXT` | Yes | |

### 3.6 `flocks` ★
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `house_id` | `UUID` | No | | → `houses.id` |
| `code` | `VARCHAR(40)` | No | | e.g. "Batch 2026-12". Unique per farm while active. |
| `breed` | `VARCHAR(80)` | Yes | | |
| `source` | `VARCHAR(120)` | Yes | | Hatchery / supplier name |
| `placement_date` | `DATE` | No | | |
| `age_at_placement_weeks` | `SMALLINT` | No | `0` | CHECK `0–120`. `0` for day-old chicks. |
| `initial_count` | `INTEGER` | No | | CHECK `> 0` |
| `stage` | `flock_stage` | No | `'REARING'` | |
| `stage_changed_at` | `TIMESTAMPTZ` | Yes | | When the stage last changed |
| `closed_reason` | `VARCHAR(200)` | Yes | | Required by the API when stage becomes `CLOSED` |
| `notes` | `TEXT` | Yes | | |

**Calculated (not stored):**
- `live_count = initial_count − SUM(mortality_logs.count)` for active mortality rows of the flock.
- `age_weeks = age_at_placement_weeks + floor((today_EAT − placement_date) / 7)`.

Not storing `live_count` means it can never drift out of step with the mortality records — important when records arrive from several phones out of order.

### 3.7 `egg_collections`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `flock_id` | `UUID` | No | | → `flocks.id` |
| `collection_date` | `DATE` | No | | EAT calendar date |
| `session` | `collection_session` | No | | |
| `healthy_eggs` | `INTEGER` | No | `0` | CHECK `>= 0`. Total eggs (52 trays + 14 = 1,574) |
| `damaged_eggs` | `INTEGER` | No | `0` | CHECK `>= 0` |
| `notes` | `VARCHAR(500)` | Yes | | |

- **Unique while active:** (`flock_id`, `collection_date`, `session`) — BR-3.
- Index: (`farm_id`, `collection_date`) for today's totals and history.
- `created_by` = the person who recorded it. Workers can never update this row (BR-6, enforced in the API).

### 3.8 `mortality_logs`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `flock_id` | `UUID` | No | → `flocks.id` |
| `log_date` | `DATE` | No | |
| `count` | `INTEGER` | No | CHECK `> 0`. API also checks it is not more than the live count. |
| `type` | `mortality_type` | No | |
| `cause` | `mortality_cause` | No | |
| `notes` | `VARCHAR(500)` | Yes | |

Index: (`flock_id`, `log_date`).

### 3.9 `health_logs`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `flock_id` | `UUID` | No | → `flocks.id` |
| `log_date` | `DATE` | No | |
| `type` | `health_type` | No | Workers: `OBSERVATION` only |
| `product` | `VARCHAR(120)` | Yes | Vaccine / drug name. Required by the API for `VACCINATION` and `TREATMENT`. |
| `dose` | `VARCHAR(60)` | Yes | Free text, e.g. "1 ml per litre" |
| `method` | `health_method` | Yes | |
| `withdrawal_until` | `DATE` | Yes | Last day eggs must not be sold (FR-6.3) |
| `notes` | `VARCHAR(1000)` | Yes | Required by the API for `OBSERVATION` |

Index: (`flock_id`, `log_date`).

### 3.10 `feed_types`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `name` | `VARCHAR(60)` | No | | Unique per farm while active |
| `is_active` | `BOOLEAN` | No | `true` | Hidden from pick list when `false`, old logs still show it |

Seeded with: Chick Mash, Growers Mash, Layers Mash.

### 3.11 `feed_logs`
| Column | Type | Null | Notes |
|---|---|:-:|---|
| `flock_id` | `UUID` | No | → `flocks.id` |
| `feed_type_id` | `UUID` | No | → `feed_types.id` |
| `log_date` | `DATE` | No | |
| `quantity_kg` | `NUMERIC(8,1)` | No | CHECK `> 0` |
| `notes` | `VARCHAR(500)` | Yes | |

Several rows per flock per day are allowed (FR-7.4). Index: (`flock_id`, `log_date`).

### 3.12 `record_corrections`
Permanent history for BR-6. One row is written **in the same database transaction** as every manager/owner update or soft-delete of an egg, mortality, health or feed record.

| Column | Type | Null | Notes |
|---|---|:-:|---|
| `entity` | `VARCHAR(40)` | No | Table name, e.g. `egg_collections` |
| `record_id` | `UUID` | No | ID of the corrected row |
| `action` | `VARCHAR(10)` | No | `UPDATE` or `DELETE` |
| `old_values` | `JSONB` | No | Changed fields before |
| `new_values` | `JSONB` | Yes | Changed fields after (`NULL` for `DELETE`) |
| `reason` | `VARCHAR(500)` | No | Mandatory, minimum 5 characters |

`created_by` = the manager/owner who made the correction. This table is **append-only**: the API has no update or delete route for it, so `deleted_at` stays `NULL`. Index: (`entity`, `record_id`).

### 3.13 `sync_conflicts`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `entity` | `VARCHAR(40)` | No | | e.g. `egg_collections` |
| `incoming_record_id` | `UUID` | No | | The rejected record's UUID from the phone |
| `existing_record_id` | `UUID` | No | | The record already on the server |
| `payload` | `JSONB` | No | | The full rejected record, exactly as sent |
| `reason` | `VARCHAR(60)` | No | | e.g. `DUPLICATE_SESSION` |
| `status` | `conflict_status` | No | `'PENDING'` | |
| `resolved_by` | `UUID` | Yes | | → `users.id` |
| `resolved_at` | `TIMESTAMPTZ` | Yes | | |

`created_by` = the user whose entry was rejected. When a manager chooses `REPLACED`, the existing record is corrected to the incoming values and a `record_corrections` row is written with the reason "Conflict resolved".

### 3.14 `sync_cursors`
| Column | Type | Null | Default | Notes |
|---|---|:-:|---|---|
| `user_id` | `UUID` | No | | → `users.id` |
| `device_id` | `VARCHAR(64)` | No | | |
| `last_pulled_seq` | `BIGINT` | No | `0` | Highest `sync_seq` the phone has received |
| `last_synced_at` | `TIMESTAMPTZ` | Yes | | Shown to owner as "last seen" per phone |

Unique: (`user_id`, `device_id`).

### 3.15 Relationships (Phase 1)

| From | To | Type | On delete |
|---|---|---|---|
| `users.farm_id` | `farms.id` | many → one | restrict |
| `houses.farm_id`, `flocks.farm_id`, all log tables `.farm_id` | `farms.id` | many → one | restrict |
| `flocks.house_id` | `houses.id` | many → one | restrict |
| `egg_collections.flock_id` | `flocks.id` | many → one | restrict |
| `mortality_logs.flock_id` | `flocks.id` | many → one | restrict |
| `health_logs.flock_id` | `flocks.id` | many → one | restrict |
| `feed_logs.flock_id` | `flocks.id` | many → one | restrict |
| `feed_logs.feed_type_id` | `feed_types.id` | many → one | restrict |
| `refresh_tokens.user_id`, `sync_cursors.user_id` | `users.id` | many → one | restrict |
| `*.created_by`, `sync_conflicts.resolved_by` | `users.id` | many → one | restrict |

"Restrict" everywhere: because nothing is hard-deleted, a parent row can never disappear from under its children.

### 3.16 Database triggers and SQL the Prisma schema cannot express
These are added as raw SQL inside the first Prisma migration (Step e):
1. `CREATE SEQUENCE global_sync_seq;`
2. A trigger on each sync table that sets `sync_seq = nextval('global_sync_seq')` and `updated_at = now()` before every insert and update.
3. Partial unique indexes (`WHERE deleted_at IS NULL`) listed above.
4. `CHECK` constraints listed above.

---

## 4. Phase 1 ERD

```mermaid
erDiagram
    farms ||--o{ users : "has"
    farms ||--o{ houses : "has"
    farms ||--o{ flocks : "has"
    farms ||--o{ feed_types : "has"
    houses ||--o{ flocks : "holds"
    flocks ||--o{ egg_collections : "produces"
    flocks ||--o{ mortality_logs : "loses"
    flocks ||--o{ health_logs : "receives"
    flocks ||--o{ feed_logs : "eats"
    feed_types ||--o{ feed_logs : "used in"
    users ||--o{ refresh_tokens : "holds"
    users ||--o{ sync_cursors : "syncs"
    users ||--o{ egg_collections : "records"
    users ||--o{ record_corrections : "makes"
    users ||--o{ sync_conflicts : "raises"

    farms {
        uuid id PK
        varchar name
        char currency
        smallint eggs_per_tray
        boolean feed_tracking_enabled
    }
    users {
        uuid id PK
        uuid farm_id FK
        varchar full_name
        varchar phone
        user_role role
        boolean is_active
    }
    houses {
        uuid id PK
        uuid farm_id FK
        varchar name
        int capacity
    }
    flocks {
        uuid id PK
        uuid farm_id FK
        uuid house_id FK
        varchar code
        date placement_date
        int initial_count
        flock_stage stage
    }
    egg_collections {
        uuid id PK
        uuid flock_id FK
        date collection_date
        collection_session session
        int healthy_eggs
        int damaged_eggs
    }
    mortality_logs {
        uuid id PK
        uuid flock_id FK
        date log_date
        int count
        mortality_type type
        mortality_cause cause
    }
    health_logs {
        uuid id PK
        uuid flock_id FK
        date log_date
        health_type type
        varchar product
        date withdrawal_until
    }
    feed_types {
        uuid id PK
        uuid farm_id FK
        varchar name
    }
    feed_logs {
        uuid id PK
        uuid flock_id FK
        uuid feed_type_id FK
        date log_date
        numeric quantity_kg
    }
    record_corrections {
        uuid id PK
        varchar entity
        uuid record_id
        jsonb old_values
        jsonb new_values
        varchar reason
    }
    sync_conflicts {
        uuid id PK
        varchar entity
        uuid existing_record_id
        jsonb payload
        conflict_status status
    }
    refresh_tokens {
        uuid id PK
        uuid user_id FK
        char token_hash
        timestamptz expires_at
    }
    sync_cursors {
        uuid id PK
        uuid user_id FK
        varchar device_id
        bigint last_pulled_seq
    }
    login_attempts {
        uuid id PK
        varchar phone
        boolean succeeded
    }
```

*(Standard columns `created_at`, `updated_at`, `created_by`, `deleted_at` and sync columns are left out of the diagram to keep it readable.)*

---

## 5. Phase 2–4 Tables (design only — not built in Phase 1)

All follow the conventions in Section 1. Only key columns are listed; each phase's Step b will finalise types and constraints.

### 5.1 Phase 2 — Expenses, sales and profit

New enums: `payment_method` (`CASH`, `MOBILE_MONEY`, `BANK`, `CREDIT`), `egg_category` (`HEALTHY`, `DAMAGED`), `income_type` (`SPENT_HENS`, `MANURE`, `OTHER`).

| Table | Key columns |
|---|---|
| `expense_categories` | name, is_active |
| `expenses` | expense_date, category_id, flock_id (nullable), amount_ugx, vendor, payment_method, reference, notes |
| `egg_prices` | egg_category, price_per_tray_ugx, effective_from |
| `egg_sales` | sale_date, buyer_name, payment_method, total_ugx, notes |
| `egg_sale_items` | egg_sale_id, flock_id (nullable), egg_category, quantity_eggs, price_per_tray_ugx, line_total_ugx |
| `other_income` | income_date, income_type, flock_id (nullable), description, amount_ugx |

Dashboard figures (laying rate, feed cost per tray, mortality rate, weekly/monthly profit) are **database views**, not tables.

### 5.2 Phase 3 — Customers, billing and reminders

New enums: `order_status`, `invoice_status`, `reminder_type`, `reminder_status`.

| Table | Key columns |
|---|---|
| `customers` | name, phone, location, credit_limit_ugx, payment_terms_days |
| `orders` | customer_id, order_date, delivery_date, status, notes |
| `order_items` | order_id, egg_category, quantity_eggs, price_per_tray_ugx |
| `invoices` | invoice_number, customer_id, order_id (nullable), issue_date, due_date, total_ugx, status |
| `invoice_lines` | invoice_id, description, quantity_eggs, price_per_tray_ugx, line_total_ugx |
| `payments` | invoice_id, payment_date, amount_ugx, payment_method, reference, receipt_number |
| `vaccination_schedules` | name, age_weeks, vaccine, method, notes (template) |
| `reminders` | reminder_type, due_date, flock_id / customer_id / invoice_id (nullable), recurrence, status |
| `notifications` | user_id, reminder_id, read_at |
| `report_exports` | report_type, parameters (JSONB), format, file_url |

**Planned additive column:** `egg_sales.customer_id` (nullable) — added in Phase 3 without changing existing rows.

### 5.3 Phase 4 — Operations, inventory, multi-farm and hardening

| Table | Key columns |
|---|---|
| `farm_memberships` | user_id, farm_id, role (a user can belong to several farms; `users.farm_id` becomes their home farm) |
| `task_templates` | title, description, recurrence_rule, house_id / flock_id (nullable), default_assignee_id |
| `tasks` | task_template_id (nullable), title, assigned_to, due_at, status, completed_at, completion_note |
| `work_schedules` | user_id, shift_date, start_time, end_time, notes |
| `suppliers` | name, phone, supplies (feed / medicine / equipment) |
| `inventory_items` | name, category, unit, reorder_level, feed_type_id (nullable link to feed) |
| `inventory_transactions` | inventory_item_id, txn_type (IN / OUT / ADJUST), quantity, unit_cost_ugx, supplier_id, feed_log_id / health_log_id / expense_id (nullable) |
| `audit_logs` | entity, record_id, action, old_values, new_values, ip_address, device_id (covers *every* table; append-only) |
| `backup_runs` | started_at, finished_at, status, size_bytes, location |

`login_attempts` was moved to Phase 1. `record_corrections` stays as the business-facing correction history; `audit_logs` adds the technical, system-wide trail.

### 5.4 Full-system relationship map (all phases)

```mermaid
erDiagram
    farms ||--o{ users : ""
    farms ||--o{ houses : ""
    houses ||--o{ flocks : ""
    flocks ||--o{ egg_collections : ""
    flocks ||--o{ mortality_logs : ""
    flocks ||--o{ health_logs : ""
    flocks ||--o{ feed_logs : ""
    feed_types ||--o{ feed_logs : ""
    expense_categories ||--o{ expenses : "P2"
    flocks ||--o{ expenses : "P2 optional"
    egg_sales ||--o{ egg_sale_items : "P2"
    flocks ||--o{ egg_sale_items : "P2 optional"
    customers ||--o{ egg_sales : "P3 optional"
    customers ||--o{ orders : "P3"
    orders ||--o{ order_items : "P3"
    customers ||--o{ invoices : "P3"
    orders |o--o| invoices : "P3"
    invoices ||--o{ invoice_lines : "P3"
    invoices ||--o{ payments : "P3"
    reminders ||--o{ notifications : "P3"
    users ||--o{ notifications : "P3"
    users ||--o{ farm_memberships : "P4"
    farms ||--o{ farm_memberships : "P4"
    task_templates ||--o{ tasks : "P4"
    users ||--o{ tasks : "P4"
    users ||--o{ work_schedules : "P4"
    suppliers ||--o{ inventory_transactions : "P4"
    inventory_items ||--o{ inventory_transactions : "P4"
    feed_types |o--o| inventory_items : "P4"
```

---

## 6. Phone (Offline) Database — IndexedDB via Dexie

Each phone keeps its own copy of the data it needs, so every screen works offline.

| Local store | Contents | Key / indexes |
|---|---|---|
| `farms`, `users`, `houses`, `flocks`, `feed_types` | Copies of server rows | `id`; `flocks` indexed by `stage` |
| `egg_collections` | Copies + new local entries | `id`; `[flock_id+collection_date+session]`; `collection_date` |
| `mortality_logs`, `health_logs`, `feed_logs` | Copies + new local entries | `id`; `[flock_id+log_date]` |
| `sync_conflicts` | Managers/owner only | `id`; `status` |
| `outbox` | Changes waiting to be sent: `{ id, entity, record_id, operation, payload, attempts, last_error, queued_at }` | auto-increment `id`; `entity` |
| `meta` | `device_id`, `last_pulled_seq`, logged-in user, last sync time | `key` |

**How a save works offline:**
1. The phone creates the UUID, writes the record to its local table **and** an `outbox` entry in one local transaction.
2. The screen updates straight away (today's totals, live bird count).
3. The sync engine sends `outbox` entries in order when online; each is removed only after the server confirms it.
4. It then pulls every server change with `sync_seq` above `last_pulled_seq` and stores them locally.

Each phone stores only the last **90 days** of daily records plus all farm, house, flock and feed-type rows, to keep storage small. Older history is fetched from the server when viewed online.

Full details of the sync protocol (endpoints, batching, conflict handling, retry timing) are in Step c (API design).

---

## 7. Data Size Estimate

| Table | Rows per year (approx.) |
|---|---|
| `egg_collections` | 2 sessions × 365 days × 1–2 laying flocks ≈ 730–1,460 |
| `mortality_logs` | ≈ 200–500 |
| `health_logs` | ≈ 50–150 |
| `feed_logs` | ≈ 730–1,460 (if enabled) |
| **Total** | **under 5,000 rows/year** — a tiny fraction of any free PostgreSQL tier's storage |
