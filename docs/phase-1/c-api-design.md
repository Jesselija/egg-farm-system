# Phase 1 — Step c: API Design

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Awaiting approval
**Date:** 9 December 2026

---

## 1. Conventions

### 1.1 Basics
| Item | Rule |
|---|---|
| Style | REST, JSON in and out (`Content-Type: application/json`) |
| Base path | `/api/v1` — every route is versioned |
| Field names | `camelCase` in JSON (the database uses `snake_case`; Prisma maps between them) |
| IDs | UUID strings. Records created on phones send their own `id`. |
| Dates | `"2026-12-09"` (calendar date in East Africa Time) |
| Timestamps | ISO 8601 UTC, e.g. `"2026-12-09T05:42:10.000Z"` |
| Eggs | Total eggs as integers (`"healthyEggs": 1574`) — the app converts to trays |
| Weight | Kilograms as a number with at most 1 decimal (`12.5`) |
| Validation | Every body, query and URL parameter is checked with a **Zod** schema before the handler runs. Unknown fields are rejected. |
| Device header | Every request from the app sends `X-Device-Id: <uuid>` (created once per phone and kept in the phone's database) |

### 1.2 Success response
```json
{ "data": { ... } }
```
Lists:
```json
{ "data": [ ... ], "page": { "nextCursor": "eyJpZCI6...", "hasMore": true } }
```
List endpoints accept `?limit=` (default 50, max 200) and `?cursor=`.

### 1.3 Error response
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some fields are invalid.",
    "details": [ { "path": "healthyEggs", "message": "Must be 0 or more" } ]
  }
}
```

| HTTP | `code` | When |
|---|---|---|
| 400 | `VALIDATION_FAILED` | Body/query failed Zod validation |
| 400 | `REASON_REQUIRED` | Manager/owner correction or delete without a reason |
| 401 | `UNAUTHENTICATED` | Missing, expired or invalid access token |
| 401 | `INVALID_CREDENTIALS` | Wrong phone or PIN |
| 403 | `FORBIDDEN` | Role not allowed (e.g. worker tries to edit) |
| 403 | `PIN_CHANGE_REQUIRED` | User must change temporary PIN first |
| 403 | `ACCOUNT_INACTIVE` | User was deactivated |
| 403 | `FEED_TRACKING_DISABLED` | Feed route used while the module is off |
| 404 | `NOT_FOUND` | Record does not exist or belongs to another farm |
| 409 | `DUPLICATE_SESSION` | Egg collection already exists for flock + date + session |
| 409 | `ALREADY_EXISTS` | Unique name/phone/code already used |
| 409 | `SETUP_ALREADY_DONE` | Setup called when an owner exists |
| 422 | `FLOCK_NOT_LAYING` | Eggs recorded for a flock that is not in `LAYING` |
| 422 | `FLOCK_CLOSED` | Any record for a closed flock |
| 422 | `LIVE_COUNT_EXCEEDED` | Mortality count larger than live birds |
| 422 | `DATE_OUT_OF_RANGE` | Future date, or a worker date older than 3 days |
| 429 | `TOO_MANY_ATTEMPTS` | Login locked (5 wrong PINs in 15 min) or general rate limit |
| 500 | `INTERNAL_ERROR` | Unexpected server error (details logged, never shown) |

---

## 2. Authentication and Security Design

### 2.1 Tokens
| Token | Lifetime | Where it lives | Purpose |
|---|---|---|---|
| **Access token** (JWT, HS256) | 15 minutes | In the app's memory only | Sent as `Authorization: Bearer <token>` on every API call |
| **Refresh token** (random 256-bit) | 30 days | `httpOnly`, `Secure`, `SameSite=Strict` cookie, path `/api/v1/auth` | Gets a new access token; rotated on every use |

JWT payload: `{ "sub": "<userId>", "farmId": "<farmId>", "role": "WORKER", "iat": ..., "exp": ... }`.

### 2.2 Same-origin set-up (why the cookie works on iPhone)
iPhone Safari blocks cookies between different websites. So the frontend host **forwards** `/api/*` to the backend (a "rewrite" rule), and the browser sees the app and API on one address. In development the Vite dev server does the same forwarding. This keeps the refresh token in a cookie JavaScript cannot read, which protects it from malicious scripts.

### 2.3 Offline login
After one online login, the phone stores the user's profile (not the PIN, not any token) in its local database. When the app opens offline, it goes straight to the home screen using that profile, and all entries go to the outbox. When the network returns, the app calls `/auth/refresh` to get an access token, then syncs. If refresh fails (expired after 30 days, or account deactivated), the app asks the user to log in again — **outbox entries are kept and sent after login**.

### 2.4 Other protections
- PINs hashed with **bcrypt** (cost 12).
- **helmet** security headers; HTTPS only in production.
- Rate limits: login lockout from `login_attempts` (5 failures / 15 min per phone) + general limit of 120 requests/minute per IP.
- Every query is filtered by the token's `farmId`, so one farm can never read another's data (ready for Phase 4).
- **Role checks run on the server** for every route; the app hiding a button is never the only protection.
- Database statement timeout of 5 seconds (needed by the sync design in Section 5.4).

---

## 3. Role Access Summary

✅ allowed · ❌ not allowed · ◐ limited (see note)

| Endpoint group | Owner | Manager | Worker |
|---|:-:|:-:|:-:|
| Setup | (only before an owner exists) | | |
| Auth (login, refresh, logout, me, change PIN) | ✅ | ✅ | ✅ |
| Farm — read | ✅ | ✅ | ✅ |
| Farm — update | ✅ | ❌ | ❌ |
| Users — list | ✅ | ✅ | ❌ |
| Users — create / update / reset PIN | ✅ | ◐ workers only | ❌ |
| Houses, flocks, feed types — read | ✅ | ✅ | ✅ |
| Houses, flocks, feed types — create / update | ✅ | ✅ | ❌ |
| Eggs, mortality, feed — create | ✅ | ✅ | ✅ |
| Health — create | ✅ | ✅ | ◐ `OBSERVATION` only |
| Eggs, mortality, health, feed — update / delete (reason required) | ✅ | ✅ | ❌ |
| Daily records — read history | ✅ | ✅ | ◐ last 7 days |
| Record corrections — read | ✅ | ✅ | ❌ |
| Sync push / pull | ✅ | ✅ | ✅ |
| Sync conflicts — read / resolve | ✅ | ✅ | ❌ |

---

## 4. Endpoints

### 4.1 System

#### `GET /api/v1/health` — public
Checks the server and database are up. The app also calls it to wake a sleeping free-tier server.
```json
200 { "data": { "status": "ok", "time": "2026-12-09T05:42:10.000Z", "version": "1.0.0" } }
```

### 4.2 Setup (one time)

#### `GET /api/v1/setup/status` — public
```json
200 { "data": { "needsSetup": true } }
```

#### `POST /api/v1/setup` — public, works only while no owner exists
```json
{
  "farm": { "name": "Example Poultry Farm" },
  "owner": { "fullName": "Farm Owner", "phone": "0772123456", "pin": "4829" },
  "deviceId": "7d1f0c2e-3b5a-4f61-9c0e-2a8b7e6d5f41"
}
```
Creates the farm, the owner (`must_change_pin = false`), and the three default feed types; logs the owner in.
```json
201 {
  "data": {
    "accessToken": "eyJhbGciOi...",
    "expiresIn": 900,
    "user": { "id": "a1...", "fullName": "Farm Owner", "phone": "+256772123456", "role": "OWNER", "mustChangePin": false, "language": "en" },
    "farm": { "id": "f1...", "name": "Example Poultry Farm", "currency": "UGX", "eggsPerTray": 30, "timezone": "Africa/Kampala", "defaultLanguage": "en", "feedTrackingEnabled": false }
  }
}
```
+ `Set-Cookie: rt=...; HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth; Max-Age=2592000`
Errors: `409 SETUP_ALREADY_DONE`, `400 VALIDATION_FAILED`.

*(Names above are sample data — you will type your own during setup.)*

### 4.3 Auth

#### `POST /api/v1/auth/login`
```json
{ "phone": "0772123456", "pin": "4829", "deviceId": "7d1f0c2e-3b5a-4f61-9c0e-2a8b7e6d5f41" }
```
`200` — same body shape as setup (`accessToken`, `expiresIn`, `user`, `farm`) + refresh cookie.
Errors: `401 INVALID_CREDENTIALS` (same message whether the phone or PIN is wrong), `403 ACCOUNT_INACTIVE`, `429 TOO_MANY_ATTEMPTS` with `"retryAfterSeconds": 840` in `details`.
If `user.mustChangePin` is `true`, every route except `/auth/change-pin`, `/auth/logout` and `/auth/me` returns `403 PIN_CHANGE_REQUIRED`.

#### `POST /api/v1/auth/refresh`
No body; uses the cookie. Revokes the old refresh token, issues a new one.
```json
200 { "data": { "accessToken": "eyJhbGciOi...", "expiresIn": 900 } }
```
Errors: `401 UNAUTHENTICATED` (missing/expired/revoked — reuse of a revoked token also revokes every token in that chain), `403 ACCOUNT_INACTIVE`.

#### `POST /api/v1/auth/logout`
Revokes the current refresh token and clears the cookie. `204 No Content`.

#### `GET /api/v1/auth/me`
```json
200 { "data": { "user": { ... }, "farm": { ... } } }
```

#### `POST /api/v1/auth/change-pin`
```json
{ "currentPin": "0000", "newPin": "7315" }
```
Rules: new PIN exactly 4 digits, not one digit repeated (`1111`), not a run up or down (`1234`, `9876`), different from current. The same rules apply to `temporaryPin` and the setup PIN; a login PIN must be 4 digits. Sets `must_change_pin = false`, revokes the user's other refresh tokens.
`200 { "data": { "ok": true } }` · Errors: `401 INVALID_CREDENTIALS`, `400 VALIDATION_FAILED`.

### 4.4 Farm

#### `GET /api/v1/farm`
`200 { "data": { "id": "f1...", "name": "...", "currency": "UGX", "eggsPerTray": 30, "timezone": "Africa/Kampala", "defaultLanguage": "en", "feedTrackingEnabled": false } }`

#### `PATCH /api/v1/farm` — owner
```json
{ "name": "Example Poultry Farm", "feedTrackingEnabled": true }
```
Allowed fields: `name`, `eggsPerTray`, `feedTrackingEnabled`, `defaultLanguage` (only `"en"` in Phase 1). `200` returns the farm.

### 4.5 Users

#### `GET /api/v1/users` — owner, manager
Query: `?includeInactive=true`.
```json
200 { "data": [ { "id": "u2...", "fullName": "Sarah Nakato", "phone": "+256701555222", "role": "WORKER", "isActive": true, "mustChangePin": true, "lastLoginAt": null, "lastSyncedAt": null } ] }
```

#### `POST /api/v1/users` — owner (any role except OWNER), manager (WORKER only)
```json
{ "fullName": "Sarah Nakato", "phone": "0701555222", "role": "WORKER", "temporaryPin": "1059" }
```
`201` returns the user (never the PIN). Errors: `409 ALREADY_EXISTS` (phone), `403 FORBIDDEN`.

#### `PATCH /api/v1/users/:id` — owner, manager (workers only)
```json
{ "fullName": "Sarah Nakato", "role": "WORKER", "isActive": false }
```
Setting `isActive: false` revokes all the user's refresh tokens. Nobody can deactivate or change the role of the owner, or of themselves. `200` returns the user.

#### `POST /api/v1/users/:id/reset-pin` — owner, manager (workers only)
```json
{ "temporaryPin": "6620" }
```
Sets `must_change_pin = true`, revokes the user's refresh tokens. `200 { "data": { "ok": true } }`.

### 4.6 Houses

| Method & path | Role | Body | Result |
|---|---|---|---|
| `GET /api/v1/houses` | all | — | list of houses |
| `POST /api/v1/houses` | owner, manager | `{ "id": "<uuid>", "name": "House 1", "capacity": 2000, "notes": null }` | `201` house |
| `PATCH /api/v1/houses/:id` | owner, manager | any of `name`, `capacity`, `notes` | `200` house |

House object:
```json
{ "id": "h1...", "name": "House 1", "capacity": 2000, "notes": null, "createdAt": "...", "updatedAt": "..." }
```

### 4.7 Flocks

#### `GET /api/v1/flocks?stage=LAYING`
`stage` optional (`REARING`, `LAYING`, `CLOSED`). Includes calculated fields.
```json
200 {
  "data": [
    {
      "id": "fl1...",
      "houseId": "h1...",
      "code": "Layers 2026-A",
      "breed": "Lohmann Brown",
      "source": null,
      "placementDate": "2026-03-02",
      "ageAtPlacementWeeks": 16,
      "initialCount": 1750,
      "stage": "LAYING",
      "stageChangedAt": "2026-04-20T06:00:00.000Z",
      "closedReason": null,
      "notes": null,
      "liveCount": 1700,
      "ageWeeks": 56,
      "withdrawalUntil": null
    }
  ]
}
```

#### `GET /api/v1/flocks/:id` — same object.

#### `POST /api/v1/flocks` — owner, manager
```json
{
  "id": "0b6c9a7e-1f2d-4c3b-8a9e-5d4c3b2a1f0e",
  "houseId": "h2...",
  "code": "Chicks 2026-12",
  "breed": null,
  "source": "Hatchery name",
  "placementDate": "2026-12-05",
  "ageAtPlacementWeeks": 0,
  "initialCount": 2000,
  "stage": "REARING",
  "notes": "Day-old chicks"
}
```
`201` flock. Errors: `409 ALREADY_EXISTS` (code), `422 DATE_OUT_OF_RANGE` (future placement date).

#### `PATCH /api/v1/flocks/:id` — owner, manager
Any of `houseId`, `code`, `breed`, `source`, `placementDate`, `ageAtPlacementWeeks`, `initialCount`, `notes`. Changing `initialCount` or `placementDate` requires `"reason"` and writes a `record_corrections` row.

#### `POST /api/v1/flocks/:id/stage` — owner, manager
```json
{ "stage": "CLOSED", "closedReason": "Sold as spent hens" }
```
Allowed moves: `REARING → LAYING`, `LAYING → CLOSED`, `REARING → CLOSED`. `closedReason` required for `CLOSED`. `200` flock.

### 4.8 Egg collections

Egg object:
```json
{
  "id": "e5a1c2d3-4b5c-4d6e-8f70-1a2b3c4d5e6f",
  "flockId": "fl1...",
  "collectionDate": "2026-12-09",
  "session": "MORNING",
  "healthyEggs": 1574,
  "damagedEggs": 9,
  "notes": null,
  "createdBy": "u2...",
  "createdAt": "2026-12-09T05:42:10.000Z",
  "updatedAt": "2026-12-09T05:42:10.000Z",
  "deletedAt": null
}
```

#### `GET /api/v1/egg-collections?flockId=&from=2026-12-01&to=2026-12-09`
Workers: `from` is forced to no earlier than 7 days ago.

#### `GET /api/v1/egg-collections/summary?date=2026-12-09`
Today's totals for the home screen (the app normally calculates this locally; this endpoint is for checking and for future reports).
```json
200 {
  "data": {
    "date": "2026-12-09",
    "flocks": [
      {
        "flockId": "fl1...",
        "code": "Layers 2026-A",
        "morning": { "healthyEggs": 1574, "damagedEggs": 9 },
        "evening": null,
        "total": { "healthyEggs": 1574, "damagedEggs": 9 }
      }
    ]
  }
}
```

#### `POST /api/v1/egg-collections` — all roles
```json
{
  "id": "e5a1c2d3-4b5c-4d6e-8f70-1a2b3c4d5e6f",
  "flockId": "fl1...",
  "collectionDate": "2026-12-09",
  "session": "MORNING",
  "healthyEggs": 1574,
  "damagedEggs": 9,
  "notes": null
}
```
Rules: flock must be `LAYING`; date not in the future (EAT); workers: date no older than 3 days; one per flock + date + session.
`201` egg object. If the same `id` already exists with the same values → `200` (safe to resend).
Errors: `409 DUPLICATE_SESSION` (body includes `"existingId"`), `422 FLOCK_NOT_LAYING`, `422 DATE_OUT_OF_RANGE`.

#### `PATCH /api/v1/egg-collections/:id` — owner, manager
```json
{ "healthyEggs": 1604, "damagedEggs": 9, "reason": "Worker miscounted one tray" }
```
Writes a `record_corrections` row in the same transaction. `200` egg object. Workers → `403 FORBIDDEN`.

#### `DELETE /api/v1/egg-collections/:id` — owner, manager
```json
{ "reason": "Entered under the wrong flock" }
```
Soft-deletes and writes a correction row. `204`.

### 4.9 Mortality, health and feed logs

These follow **exactly the same pattern** as egg collections (`GET` list with `flockId/from/to`, `POST` with phone-generated `id`, `PATCH` and `DELETE` for owner/manager with mandatory `reason`).

| Resource | Path | Create body | Extra rules |
|---|---|---|---|
| Mortality | `/api/v1/mortality-logs` | `{ "id", "flockId", "logDate", "count": 3, "type": "DEATH", "cause": "HEAT", "notes" }` | `count` ≤ live birds → else `422 LIVE_COUNT_EXCEEDED`; flock not `CLOSED` |
| Health | `/api/v1/health-logs` | `{ "id", "flockId", "logDate", "type": "VACCINATION", "product": "Newcastle (Lasota)", "dose": "1 vial per 1000 birds", "method": "DRINKING_WATER", "withdrawalUntil": null, "notes": null }` | Worker: `type` must be `OBSERVATION` and `notes` required; `product` required for `VACCINATION`/`TREATMENT` |
| Feed types | `/api/v1/feed-types` | `{ "id", "name": "Layers Mash" }` | Read: all. Create/`PATCH` (`name`, `isActive`): owner, manager. No delete — use `isActive: false`. Names are unique on the farm ignoring capital letters ("layers mash" = "Layers Mash"): `409 ALREADY_EXISTS`. |
| Feed logs | `/api/v1/feed-logs` | `{ "id", "flockId", "feedTypeId", "logDate", "quantityKg": 12.5, "notes" }` | All routes return `403 FEED_TRACKING_DISABLED` when the farm switch is off; `quantityKg` > 0, max 1 decimal |

### 4.10 Record corrections

#### `GET /api/v1/record-corrections?entity=egg_collections&recordId=e5a1...` — owner, manager
```json
200 {
  "data": [
    {
      "id": "rc1...",
      "entity": "egg_collections",
      "recordId": "e5a1...",
      "action": "UPDATE",
      "oldValues": { "healthyEggs": 1574 },
      "newValues": { "healthyEggs": 1604 },
      "reason": "Worker miscounted one tray",
      "createdBy": "u1...",
      "createdByName": "Farm Manager",
      "createdAt": "2026-12-09T09:15:00.000Z"
    }
  ]
}
```
No create, update or delete routes exist — rows are only written by the server during corrections.

---

## 5. Offline Sync Protocol

### 5.1 What syncs, and how
| Data | How the app writes it | How the app reads it |
|---|---|---|
| Egg collections, mortality, health, feed logs | **Offline** — local database + outbox → `POST /sync/push` | `GET /sync/pull` |
| Corrections by manager/owner (update/delete with reason) | **Offline** — outbox → `POST /sync/push` | `GET /sync/pull` |
| Farm settings, users, houses, flocks, feed types | **Online only** — direct REST calls (rare admin tasks; the button is disabled with "Needs internet" when offline) | `GET /sync/pull` |

### 5.2 `POST /api/v1/sync/push` — all roles
Sends up to **100** outbox entries in order.
```json
{
  "deviceId": "7d1f0c2e-3b5a-4f61-9c0e-2a8b7e6d5f41",
  "changes": [
    {
      "opId": "op-000123",
      "entity": "egg_collections",
      "op": "create",
      "record": {
        "id": "e5a1c2d3-4b5c-4d6e-8f70-1a2b3c4d5e6f",
        "flockId": "fl1...",
        "collectionDate": "2026-12-09",
        "session": "MORNING",
        "healthyEggs": 1574,
        "damagedEggs": 9,
        "notes": null
      }
    },
    {
      "opId": "op-000124",
      "entity": "mortality_logs",
      "op": "update",
      "record": { "id": "m9...", "count": 2 },
      "reason": "Double counted one bird"
    }
  ]
}
```
`entity` ∈ `egg_collections`, `mortality_logs`, `health_logs`, `feed_logs`. `op` ∈ `create`, `update`, `delete` (`update`/`delete` need `reason`).

Each change is processed **in its own database transaction**, using the same module service code as the REST routes, so the rules are identical. One bad entry never blocks the others.

```json
200 {
  "data": {
    "results": [
      { "opId": "op-000123", "status": "applied", "record": { ... } },
      { "opId": "op-000124", "status": "rejected", "error": { "code": "FORBIDDEN", "message": "Workers cannot change saved records." } }
    ],
    "serverTime": "2026-12-09T05:42:12.000Z"
  }
}
```

| `status` | Meaning | What the phone does |
|---|---|---|
| `applied` | Saved | Removes the outbox entry; stores the server's copy |
| `duplicate` | This exact `id` was already saved earlier (resent after a lost reply) | Treated as success; removes outbox entry |
| `conflict` | Same flock + date + session already saved by someone else. The entry was stored in `sync_conflicts` for manager review. Includes `conflictId` and `existingRecord`. | Removes outbox entry; replaces its local copy with `existingRecord`; shows "Your Morning entry was sent to the manager for review" |
| `rejected` | Broke a rule (validation, permission, closed flock, live count…) | Keeps the entry, marks it ⚠️ with the message. Owner/manager can fix or discard it; a worker's rejected entry is shown to them with the reason and is discarded only by them tapping "OK, discard". |

If the whole request fails (no network, server asleep, 5xx), nothing is removed and the phone retries with back-off: 5 s, 15 s, 45 s, 2 min, then every 5 min while the app is open.

### 5.3 `GET /api/v1/sync/pull?since=10452&limit=500` — all roles
Returns every row changed after `since`, including soft-deleted rows (so phones can remove them).
```json
200 {
  "data": {
    "changes": {
      "farms": [ { ... } ],
      "users": [ { "id": "u2...", "fullName": "Sarah Nakato", "role": "WORKER", "isActive": true } ],
      "houses": [],
      "flocks": [ { ... } ],
      "feedTypes": [],
      "eggCollections": [ { ... } ],
      "mortalityLogs": [],
      "healthLogs": [],
      "feedLogs": [],
      "syncConflicts": [],
      "recordCorrections": []
    },
    "nextSince": 10517,
    "hasMore": false
  }
}
```
- The phone keeps calling with `since = nextSince` while `hasMore` is `true`, then saves `nextSince` as its `last_pulled_seq`.
- First sync (`since=0`) sends everything the phone is allowed to hold: all farm, user, house, flock and feed-type rows, plus daily records from the last **90 days** (owner/manager) or **7 days** (worker).
- `users` rows contain only `id`, `fullName`, `role`, `isActive` — never phone numbers or PIN hashes to workers.
- `syncConflicts` and `recordCorrections` are only sent to owner/manager.
- The server updates `sync_cursors` for this user + device.

### 5.4 Making sure pull never misses a change
Each change gets a `sync_seq` number when it is written, but a slow transaction could save number 100 *after* number 101 is already visible. A phone that pulled at that moment would jump past 100 and never see it.

**Rule:** pull only returns rows whose `updated_at` is more than **10 seconds old**, and every database transaction is limited to **5 seconds**. Any row older than 10 seconds is therefore already saved (or cancelled), so no lower number can appear later. The cost is that other phones see a new entry about 10 seconds later, which does not matter on a farm. The phone that made the entry already has it.

### 5.5 Conflicts — manager review

#### `GET /api/v1/sync/conflicts?status=PENDING` — owner, manager
```json
200 {
  "data": [
    {
      "id": "sc1...",
      "entity": "egg_collections",
      "reason": "DUPLICATE_SESSION",
      "status": "PENDING",
      "existingRecord": { "id": "e5a1...", "healthyEggs": 1574, "damagedEggs": 9, "createdByName": "Sarah Nakato" },
      "incoming": { "id": "e7b2...", "healthyEggs": 1590, "damagedEggs": 6, "createdByName": "Farm Manager" },
      "createdAt": "2026-12-09T07:01:00.000Z"
    }
  ]
}
```

#### `POST /api/v1/sync/conflicts/:id/resolve` — owner, manager
```json
{ "resolution": "REPLACE", "reason": "Manager recount is correct" }
```
`resolution` ∈ `KEEP_EXISTING`, `REPLACE`. `REPLACE` updates the existing record with the incoming values and writes a `record_corrections` row. `200` returns the resolved conflict.

### 5.6 When sync runs (phone side)
1. **Background Sync** (Android Chrome): the service worker registers a `sync` event whenever the outbox gets a new entry; the browser runs it when the network is back, even if the app is closed.
2. **App open** and **`online` event**: runs push, then pull.
3. **Every 5 minutes** while the app is open and online.
4. **"Sync now"** button.
Only one sync runs at a time (a lock in the phone's database).

---

## 6. Complete Phase 1 Route List

| # | Method | Path | Roles |
|---|---|---|---|
| 1 | GET | `/api/v1/health` | public |
| 2 | GET | `/api/v1/setup/status` | public |
| 3 | POST | `/api/v1/setup` | public (once) |
| 4 | POST | `/api/v1/auth/login` | public |
| 5 | POST | `/api/v1/auth/refresh` | cookie |
| 6 | POST | `/api/v1/auth/logout` | all |
| 7 | GET | `/api/v1/auth/me` | all |
| 8 | POST | `/api/v1/auth/change-pin` | all |
| 9 | GET | `/api/v1/farm` | all |
| 10 | PATCH | `/api/v1/farm` | owner |
| 11 | GET | `/api/v1/users` | owner, manager |
| 12 | POST | `/api/v1/users` | owner, manager◐ |
| 13 | PATCH | `/api/v1/users/:id` | owner, manager◐ |
| 14 | POST | `/api/v1/users/:id/reset-pin` | owner, manager◐ |
| 15 | GET | `/api/v1/houses` | all |
| 16 | POST | `/api/v1/houses` | owner, manager |
| 17 | PATCH | `/api/v1/houses/:id` | owner, manager |
| 18 | GET | `/api/v1/flocks` | all |
| 19 | GET | `/api/v1/flocks/:id` | all |
| 20 | POST | `/api/v1/flocks` | owner, manager |
| 21 | PATCH | `/api/v1/flocks/:id` | owner, manager |
| 22 | POST | `/api/v1/flocks/:id/stage` | owner, manager |
| 23 | GET | `/api/v1/egg-collections` | all◐ |
| 24 | GET | `/api/v1/egg-collections/summary` | all |
| 25 | POST | `/api/v1/egg-collections` | all |
| 26 | PATCH | `/api/v1/egg-collections/:id` | owner, manager |
| 27 | DELETE | `/api/v1/egg-collections/:id` | owner, manager |
| 28–31 | GET, POST, PATCH, DELETE | `/api/v1/mortality-logs[/:id]` | as eggs |
| 32–35 | GET, POST, PATCH, DELETE | `/api/v1/health-logs[/:id]` | as eggs; worker◐ |
| 36–38 | GET, POST, PATCH | `/api/v1/feed-types[/:id]` | read all; write owner, manager |
| 39–42 | GET, POST, PATCH, DELETE | `/api/v1/feed-logs[/:id]` | as eggs; module switch |
| 43 | GET | `/api/v1/record-corrections` | owner, manager |
| 44 | POST | `/api/v1/sync/push` | all |
| 45 | GET | `/api/v1/sync/pull` | all |
| 46 | GET | `/api/v1/sync/conflicts` | owner, manager |
| 47 | POST | `/api/v1/sync/conflicts/:id/resolve` | owner, manager |

---

## 7. Backend Module Layout (how the routes are organised)

One folder per feature; each has the same four files, so Phase 2+ modules plug in the same way:

```
server/src/modules/
  setup/        auth/        farm/        users/
  houses/       flocks/      eggs/        mortality/
  health/       feed/        corrections/ sync/
    ├─ <name>.routes.ts      URL → handler, role guard, validation
    ├─ <name>.schemas.ts     Zod schemas (request + response)
    ├─ <name>.service.ts     business rules + database work (used by REST and by sync push)
    └─ <name>.test.ts        tests
```
Shared pieces (`server/src/core/`): error handler, `requireAuth`, `requireRole`, `validate`, database client, EAT date helpers, correction writer.
