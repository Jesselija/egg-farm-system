# Phase 1 — Step a: Requirements and User Stories

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Approved (with change: worker entries are final once saved)
**Date:** 9 December 2026

---

## 1. Farm Context (confirmed facts)

| Item | Value |
|---|---|
| Location | Uganda |
| Currency | Uganda Shillings (UGX), whole numbers only, shown as `UGX 12,000` |
| Time zone | East Africa Time (Africa/Kampala, UTC+3) |
| Birds | ~1,700 laying birds (existing flock) + 2,000 chicks just placed (new batch) |
| Egg unit | Trays of 30 eggs |
| Egg categories | **Healthy** and **Damaged** (no size grades) |
| Collections | Twice a day: **Morning** and **Evening** |
| Feed | Bought in kilograms; not recorded today, but tracking must be available as an option |
| Users | Owner, Farm Manager, Egg Worker (all on smartphones) |
| Language | English now; the app must be able to add another language later without code rewrites |
| Connectivity | Unreliable; the app must work fully offline and sync later |
| Budget | UGX 0 / $0 per month (free tiers only) |

**Not yet known (entered in the app during setup, no code impact):** breed of each flock, number and names of houses/pens.

---

## 2. Phase 1 Scope

### 2.1 In scope
1. Login, user accounts and roles (owner, manager, worker).
2. Farm setup: farm details, houses/pens.
3. Flocks/batches: create, view, change stage (rearing → laying → closed).
4. Daily egg collection: morning and evening, healthy and damaged, counted in trays + loose eggs.
5. Mortality log (deaths and culls) that keeps the live bird count up to date.
6. Health log (vaccinations, treatments, observations).
7. Feed log in kilograms — **optional**, switched on or off by the owner.
8. Offline mode and sync.
9. Install to the phone's home screen.
10. Language-ready text (English only for now).

### 2.2 Out of scope for Phase 1 (belongs to later phases)
- Money of any kind: expenses, sales, prices, profit, laying rate and other KPIs (Phase 2).
- Customers, orders, invoices, reminders, PDF/Excel exports (Phase 3).
- Tasks, inventory/feed stock, multi-farm, audit log, backups UI (Phase 4).

---

## 3. User Roles and Permissions

| Action | Owner | Manager | Worker |
|---|:-:|:-:|:-:|
| Change farm settings (name, feed tracking on/off) | ✅ | ❌ | ❌ |
| Add / deactivate **managers** | ✅ | ❌ | ❌ |
| Add / deactivate **workers**, reset their PIN | ✅ | ✅ | ❌ |
| Add / edit houses | ✅ | ✅ | ❌ |
| Create flocks, change flock stage, close flocks | ✅ | ✅ | ❌ |
| View flocks and live bird counts | ✅ | ✅ | ✅ |
| Record egg collections | ✅ | ✅ | ✅ |
| Edit any record (eggs, mortality, health, feed) — reason required | ✅ | ✅ | ❌ |
| Delete (soft) any record — reason required | ✅ | ✅ | ❌ |
| Edit or delete **own** records after saving | ✅ | ✅ | ❌ **Never** (entries are final) |
| Record mortality | ✅ | ✅ | ✅ |
| Record vaccinations / treatments | ✅ | ✅ | ❌ |
| Record health observations (e.g. "5 birds coughing") | ✅ | ✅ | ✅ |
| Record feed (when enabled) | ✅ | ✅ | ✅ |
| Manage feed type list | ✅ | ✅ | ❌ |
| View history of all records | ✅ | ✅ | Last 7 days |

---

## 4. Functional Requirements

### FR-1 Authentication and users
- **FR-1.1** First launch on a new server runs a one-time **setup** that creates the farm and the owner account. Setup is locked once an owner exists.
- **FR-1.2** Users log in with **phone number + a 4-digit PIN**, typed on large on-screen number buttons (changed from "6 digits minimum" on 10 Dec 2026 so local farm staff find it as easy as an ATM or mobile money PIN; the lockout in FR-1.7 keeps a 4-digit PIN safe). PINs that are one digit repeated (1111) or a simple run (1234, 9876) are refused. The phone number format is Ugandan (`07XX XXX XXX` or `+256 7XX XXX XXX`) and is stored in `+2567XXXXXXXX` form.
- **FR-1.3** After login the user stays logged in for 30 days on that phone, including while offline. The app opens straight to the home screen.
- **FR-1.4** The owner can create manager and worker accounts; a manager can create worker accounts. Each account has a full name, phone number, role and a temporary PIN.
- **FR-1.5** A user must change a temporary PIN on first login.
- **FR-1.6** Owner/manager can deactivate an account. A deactivated user is logged out on all phones at their next sync and cannot log in again.
- **FR-1.7** After 5 wrong PINs in 15 minutes, login for that phone number is blocked for 15 minutes.

### FR-2 Farm setup
- **FR-2.1** Farm record holds: name, currency (UGX), eggs per tray (default 30), time zone, default language, and a **feed tracking enabled** switch (default off).
- **FR-2.2** Houses/pens can be added and edited with a name and optional capacity.

### FR-3 Flocks
- **FR-3.1** A flock has: code/name (e.g. "Batch 2026-12"), house, breed, source/hatchery, placement date, age at placement (weeks), initial bird count, stage and notes.
- **FR-3.2** Stages: **Rearing** (chicks/growers, no eggs), **Laying**, **Closed** (sold or culled out).
- **FR-3.3** Live bird count = initial count − all deaths and culls recorded for the flock. It is calculated, never typed.
- **FR-3.4** Current age in weeks is calculated from placement date and age at placement.
- **FR-3.5** When a rearing flock reaches 18 weeks of age, the home screen shows a prompt: "Batch X is 18 weeks old — move to Laying?" (manager/owner only).
- **FR-3.6** A closed flock is read-only and hidden from entry screens.

### FR-4 Egg collection
- **FR-4.1** One egg collection = one flock + one date + one session (Morning or Evening).
- **FR-4.2** The entry screen pre-selects:
  - **date** = today,
  - **session** = Morning before 12:00, Evening from 12:00,
  - **flock** = the only laying flock (if there is exactly one).
- **FR-4.3** Healthy eggs are entered as **trays + loose eggs** using a large on-screen number pad. Damaged eggs are entered as a single egg count (with an option to switch to trays + eggs).
- **FR-4.4** The system stores egg counts as whole **egg numbers** (e.g. 52 trays + 14 eggs = 1,574 eggs) and always displays them as trays + eggs.
- **FR-4.5** Only one collection per flock, date and session is allowed. If one exists, the app says "Morning already recorded for Batch X". A manager/owner is offered **edit**; a worker is told to ask the manager.
- **FR-4.6** If healthy + damaged eggs in one session is greater than the flock's live bird count, the app shows a warning but still allows saving (counts can be off while mortality is not yet recorded).
- **FR-4.7** The home screen shows **today's totals** per laying flock: morning, evening, day total, healthy vs damaged, in trays + eggs.
- **FR-4.8** A history screen lists daily totals per flock (newest first), with each session tappable to view or edit.

### FR-5 Mortality
- **FR-5.1** A mortality record has: flock, date, number of birds, type (**death** or **cull**), cause (pick list: Disease, Heat, Predator, Injury, Unknown, Other) and notes.
- **FR-5.2** The number of birds cannot be more than the flock's current live count.
- **FR-5.3** Saving a mortality record updates the live count everywhere in the app immediately, even offline.

### FR-6 Health
- **FR-6.1** A health record has: flock, date, type (**Vaccination**, **Treatment**, **Observation**, **Vet visit**), product/vaccine name, dose, method (Drinking water, Injection, Eye drop, Spray, Feed, Other), withdrawal end date (optional) and notes.
- **FR-6.2** Workers may only create **Observation** records.
- **FR-6.3** If a treatment has a withdrawal end date in the future, the flock card shows "Egg withdrawal until DD MMM" as a warning.

### FR-7 Feed (optional module)
- **FR-7.1** The owner can switch feed tracking on or off in farm settings. When off, feed screens and buttons are hidden; existing records are kept.
- **FR-7.2** A feed record has: flock, date, feed type and quantity in **kg** (one decimal allowed, e.g. 12.5 kg).
- **FR-7.3** Feed types are a pick list managed by owner/manager, pre-filled with: Chick Mash, Growers Mash, Layers Mash.
- **FR-7.4** Several feed records per flock per day are allowed (e.g. morning and evening feeding).

### FR-8 Offline and sync
- **FR-8.1** Every screen and every entry works with no internet connection after the user has logged in once.
- **FR-8.2** Records are saved on the phone first, then sent to the server when a connection is available.
- **FR-8.3** Sync runs: (a) automatically through Background Sync where the phone supports it (Android Chrome), (b) whenever the phone comes back online or the app is opened, and (c) on a **Sync now** button.
- **FR-8.4** Each record gets its permanent ID (UUID) on the phone, so sending the same record twice never creates a duplicate.
- **FR-8.5** The app shows sync status at all times: ✅ All synced / ⏳ N waiting / ⚠️ Problem.
- **FR-8.6** Changes made on other phones are downloaded during sync (e.g. the manager sees the worker's morning entry).
- **FR-8.7** If two phones record the same flock/date/session while offline, the first one to reach the server is kept and the second is stored as a **conflict** for a manager/owner to review. The manager sees both versions and chooses which one stands; the worker who sent it is told it was sent for review.

### FR-9 Installation and language
- **FR-9.1** The app can be installed to the home screen on Android and iPhone and opens full-screen like a normal app.
- **FR-9.2** All on-screen text comes from a language file (`en`). Adding a new language later means adding one translated file plus a language picker — no screen changes.
- **FR-9.3** Each user has a language preference (only English available in Phase 1).

---

## 5. Non-Functional Requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-1 | Speed of entry | A worker can record one egg collection in **under 10 seconds** from the home screen (about 3 taps + number entry). |
| NFR-2 | Mobile-first | Designed first for a **360 px** wide screen; usable one-handed; all buttons at least **48 × 48 px**; text at least 16 px. |
| NFR-3 | Offline | 100% of Phase 1 features work offline after first login. |
| NFR-4 | Performance | App opens in under 3 seconds on a mid-range Android phone; first download under 500 KB (compressed) so it is cheap on mobile data. |
| NFR-5 | Browser support | Android Chrome (last 2 years of versions) and iPhone Safari (iOS 16.4 or newer). |
| NFR-6 | Reliability | No entry is ever lost: it stays on the phone until the server confirms it. |
| NFR-7 | Security | PINs stored as bcrypt hashes; HTTPS only; short-lived access tokens (15 min) with 30-day refresh tokens that can be revoked; login rate limiting; every API input validated; role checks on the server for every route. |
| NFR-8 | Data integrity | Soft delete only (`deleted_at`); every record keeps `created_by`, `created_at`, `updated_at`. Dates are stored as calendar dates in East Africa Time. |
| NFR-9 | Cost | Runs on free tiers only (frontend, backend and PostgreSQL). |
| NFR-10 | Server sleep | The free backend may sleep and take ~50 seconds to wake. Users must never wait for it: entries save instantly on the phone and sync in the background. |
| NFR-11 | Maintainability | TypeScript everywhere; one module per feature on both frontend and backend; versioned API (`/api/v1`); database changes only through Prisma migrations. |
| NFR-12 | Extensibility | Database designed for all four phases; new modules plug in without changing Phase 1 tables except for planned, additive columns. |
| NFR-13 | Localisation | No hard-coded user-facing text in components; numbers formatted with thousands separators (`1,574`); dates shown as `09 Dec 2026`. |

---

## 6. User Stories

Priority uses MoSCoW: **M** = Must have, **S** = Should have, **C** = Could have.

### Epic E1 — Accounts and access

**US-01 (M)** As the **owner**, I want to set up the farm and my account the first time the system runs, so that I control who uses it.
- Given no owner exists, when I open the app, then I see a setup screen asking for farm name, my name, phone and a 4-digit PIN.
- Given an owner already exists, the setup screen is never shown again.

**US-02 (M)** As **any user**, I want to log in with my phone number and PIN and stay logged in, so that I do not type a password every day.
- Given correct details, I reach the home screen and stay logged in for 30 days, even with no internet.
- Given 5 wrong PINs in 15 minutes, login is blocked for 15 minutes with a clear message.

**US-03 (M)** As the **owner**, I want to add the farm manager and the egg worker with their roles, so that each person sees only what they need.
- I can enter name, phone, role and a temporary PIN.
- The new user must change the PIN on first login.
- A manager can add workers but not managers.

**US-04 (M)** As the **owner or manager**, I want to deactivate an account (e.g. a worker leaves or a phone is lost), so that it can no longer access farm data.
- After deactivation, that user cannot log in and is logged out on their phone at its next sync.

**US-05 (S)** As **any user**, I want to change my own PIN, and as owner/manager I want to reset a worker's forgotten PIN.

### Epic E2 — Farm and flocks

**US-06 (M)** As the **manager**, I want to add the farm's houses/pens, so that each flock is linked to where it lives.

**US-07 (M)** As the **manager**, I want to register a flock (e.g. the 1,700 layers and the new 2,000 chicks) with its house, breed, placement date, age and starting count, so that all records attach to the right batch.
- Required: name/code, house, placement date, age at placement (weeks), initial count, stage.
- Breed and source are optional.

**US-08 (M)** As **any user**, I want to see each flock's live bird count, age in weeks and stage on a flock card, so that I always know the current state.
- Live count = initial − deaths − culls, updated instantly.

**US-09 (M)** As the **manager**, I want to move a flock from Rearing to Laying, and later Close it, so that egg screens only show flocks that lay.
- Rearing flocks do not appear on the egg entry screen.
- At 18 weeks the app prompts me to move the flock to Laying.

### Epic E3 — Egg collection

**US-10 (M)** As the **egg worker**, I want to record a collection (healthy trays + loose eggs, and damaged eggs) in under 10 seconds, so that recording never slows down my work.
- Date, session and flock are pre-filled.
- Big number pad; no keyboard typing needed.
- After saving, I see a confirmation like "Morning saved — 52 trays + 14 healthy, 9 damaged".

**US-11 (M)** As the **egg worker**, I want the app to stop me from recording the same session twice, so that totals are not doubled.
- If Morning already exists for that flock and date, the app offers to edit it instead.

**US-12 (M)** As the **owner**, I want worker entries to be final the moment they are saved, and only a manager or owner able to correct them with a written reason, so that records cannot be falsified.
- A worker sees a confirmation screen ("52 trays + 14 healthy, 9 damaged — Save?") before an entry is saved, because it cannot be changed afterwards.
- After saving, a worker has no edit or delete option on any record, including entries still waiting to sync.
- A manager/owner correction requires a reason, and the original values, new values, reason, who and when are kept permanently in a correction history.
- If a worker made a mistake, they report it to the manager, who corrects it.

**US-13 (M)** As the **owner or manager**, I want the home screen to show today's eggs (morning, evening, total, healthy vs damaged) in trays, so that I know the day's output at a glance.

**US-14 (S)** As the **owner or manager**, I want a daily history per flock, so that I can look back at past days and spot changes.

### Epic E4 — Mortality and health

**US-15 (M)** As **any user**, I want to record dead or culled birds with a cause, so that the live bird count is always correct.
- I cannot record more birds than the flock has alive.

**US-16 (M)** As the **manager**, I want to record vaccinations and treatments with product, dose, method and egg-withdrawal end date, so that there is a health history for each flock.

**US-17 (S)** As the **egg worker**, I want to record what I observe (e.g. "birds not eating in House 2"), so that the manager is informed.

**US-18 (S)** As **any user**, I want to see a warning on a flock if it is still in an egg-withdrawal period, so that eggs that must not be sold are noticed.

### Epic E5 — Feed (optional)

**US-19 (S)** As the **owner**, I want to switch feed tracking on or off, so that the app only asks for feed once we are ready to record it.

**US-20 (S)** As **any user**, when feed tracking is on, I want to record kilograms of feed given to a flock, so that feed use is known.

**US-21 (C)** As the **manager**, I want to manage the list of feed types, so that it matches the feeds we buy.

### Epic E6 — Offline and installation

**US-22 (M)** As **any user**, I want to record everything without internet, so that bad network never stops work.

**US-23 (M)** As **any user**, I want my records to sync automatically when the network returns, and to have a "Sync now" button, so that the office and other phones see my data.
- Re-sending never creates duplicates.

**US-24 (M)** As **any user**, I want to see clearly whether my records are synced or waiting, so that I trust the data has been saved.

**US-25 (S)** As the **manager**, I want to review entries that clashed during offline sync and decide which one stands, so that no one's work is silently overwritten and workers cannot overwrite each other.

**US-26 (M)** As **any user**, I want to install the app on my phone's home screen, so that I open it like a normal app.

### Epic E7 — Language

**US-27 (S)** As the **owner**, I want all text in the app to come from a language file, so that a second language (e.g. Luganda) can be added later without rebuilding screens.

---

## 7. Business Rules

| ID | Rule |
|---|---|
| BR-1 | 1 tray = 30 eggs (stored as a farm setting so it can change). |
| BR-2 | Egg counts are stored as total eggs (integers). Display = `floor(eggs / 30)` trays + `eggs mod 30` eggs. |
| BR-3 | One egg collection per flock + date + session (among non-deleted records). |
| BR-4 | Only flocks in the **Laying** stage accept egg collections. |
| BR-5 | Live birds = initial count − sum of mortality counts (deaths + culls). Never negative. |
| BR-6 | Worker entries (eggs, mortality, health observations, feed) are **final once saved**. Only a manager or owner can correct or delete a record, a reason is mandatory, and every correction is kept in a permanent correction history. |
| BR-7 | "Today" is always calculated in East Africa Time, not the phone's or server's time zone. |
| BR-8 | Records are never hard-deleted; deletion sets `deleted_at`. |
| BR-9 | Money amounts (from Phase 2) will be stored as whole UGX integers — no decimals. |
| BR-10 | Feed quantity is in kilograms with at most one decimal place. |

---

## 8. Updates to the Planned Database (based on your answers)

These changes will be applied in Step b (Database Design):

1. **Removed** `egg_grades` and `egg_collection_grades` — the farm does not grade by size. Size grading goes to the Parking Lot.
2. `egg_collections` columns become: `flock_id`, `collection_date`, `session` (MORNING / EVENING), `healthy_eggs`, `damaged_eggs`, `notes`.
3. `flocks.stage` = REARING / LAYING / CLOSED.
4. `farms` gains `feed_tracking_enabled` (boolean, default false) and `default_language` ('en').
5. `users` gains `language` ('en') and `must_change_pin` (boolean).
6. A `login_attempts` table moves from Phase 4 to Phase 1 because FR-1.7 needs it. Phase 4 will still extend security hardening.
7. New `record_corrections` table (correction history for BR-6) and `sync_conflicts` table (conflicts awaiting manager review, FR-8.7).

## 9. Technical Decisions Recorded

| Decision | Choice |
|---|---|
| Backend framework | **Express** + TypeScript |
| Database | **PostgreSQL** with Prisma. Local development: PostgreSQL on your Mac. Production (to fit the $0 budget): a free hosted PostgreSQL service, chosen in Step g. |
| Hosting budget | $0 — free tiers only |
| Code delivery | Files written directly into `Desktop/Egg Farm system` |
| Code editor | VS Code, to be reinstalled at the start of Step e |
| Report style | APA 7th edition, no page limit, personal project |
| Language | English; translation-ready |
