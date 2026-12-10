# Phase 1 — Step f: Testing

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Awaiting approval
**Date:** 10 December 2026

---

## 1. Summary

| Item | Result |
|---|---|
| Automated tests | **258 pass, 0 fail** (171 server, 87 phone app) |
| Server code covered by tests | 94 % of lines, 82 % of branches |
| Phone app code covered by tests | 75 % of lines (screens not covered here were checked in a real browser, Section 5) |
| Type check (server, app, service worker) | No errors |
| Production build | Builds; first download **180 kB** compressed (limit 500 kB) |
| Offline check in a real browser | Passed: app opened, entries saved, live count updated and both entries reached the server once, with no server running during entry |
| Defects found and fixed during testing | 7 (Section 6) |
| Still to test on real phones | Android Chrome and iPhone install, Background Sync, speed on a low-cost phone (Section 7) |

Every functional requirement (FR) in Step a has at least one automated test or a recorded browser check (Section 4).

---

## 2. How the Testing Was Done

| Level | Tool | What it checks | Where |
|---|---|---|---|
| **Server unit and API tests** | Vitest + Supertest | Every route through the real Express app and a real PostgreSQL test database: rules, roles, validation, corrections, sync and conflicts | `server/src/**/*.test.ts` |
| **Phone app unit tests** | Vitest + fake IndexedDB | Trays maths, dates in East Africa Time, PIN and phone rules, the outbox, the sync engine, login session, token refresh | `client/src/lib`, `client/src/sync`, `client/src/auth` |
| **Phone app screen tests** | Vitest + Testing Library (jsdom) | Screens used the way a person uses them: tapping number-pad keys, chips and buttons, reading the text shown | `client/src/screens/*.test.tsx` |
| **Real browser checks** | Built-in Chromium browser at 360 × 740 px | The production build with its service worker: offline start, offline entry, sync, app update, button and text sizes | Section 5 |

Rules followed:

- Server tests use a **separate test database** (`.env.test`), emptied before each test. Development data is never touched.
- The browser checks used a **throwaway farm** on the test database, deleted afterwards together with the phone's stored data.
- Tests use the farm's own words (trays, sessions, "birds alive") so a failing test explains what broke.

### 2.1 Running the tests

```bash
npm test
```

```bash
npm run test:coverage -w server
```

```bash
npm run test:coverage -w client
```

```bash
npm run typecheck -w client
```

---

## 3. Results

### 3.1 Server — 171 tests, all pass

| Test file | Tests | Covers |
|---|---|---|
| `core/core.test.ts` | 9 + cases | Ugandan phone formats, East Africa Time dates, correction history helpers |
| `modules/setup` | 8 + cases | First-time setup, runs once only, weak PINs refused |
| `modules/auth` | 26 + cases | Login, 5-wrong-PIN lockout, 15-minute unlock, token refresh and theft detection, logout, change PIN, role checks |
| `modules/users` | 17 | Who may add, change, deactivate and reset whom |
| `modules/farm` | 5 | Farm settings, owner only |
| `modules/houses` | 7 | Houses, unique names |
| `modules/flocks` | 14 | Age, live count, stages, closed flock read-only, reason for key changes |
| `modules/eggs` | 17 | One collection per session, laying flocks only, date limits, worker entries final, corrections, today's totals |
| `modules/mortality` | 8 | Live count, cannot exceed birds alive (also when two arrive at once) |
| `modules/health` | 7 | Workers record observations only, withdrawal date |
| `modules/feed` | 7 | Feed tracking switch, kg with one decimal, feed type names unique ignoring capitals |
| `modules/corrections` | 5 | Correction history, read-only, managers only |
| `modules/sync` | 21 | Push, resend = duplicate, conflicts, pull paging, deletions, settle delay, privacy |
| `modules/system` | 3 | Health check, standard error shapes |

"+ cases" means one test runs for several inputs (for example every weak PIN), which is why the files add up to more than their test names.

**Coverage:** 94.2 % of lines, 81.8 % of branches, 94.9 % of functions. Most uncovered lines are the start-up file and rare database race paths (two phones saving the same new record in the same millisecond), which the code handles but a test cannot reliably trigger.

### 3.2 Phone app — 87 tests, all pass

| Test file | Tests | Covers |
|---|---|---|
| `lib/lib.test.ts` | 22 | Text and plurals, trays maths, farm-time dates, phone and PIN rules, number pad, generated PINs, who manages whom, install card rules |
| `sync/sync.test.ts` | 15 | Outbox, sending and receiving, refused entries, clashes, partial sends, keeping only recent records, offline live count |
| `auth/auth.test.ts` | 11 | Login, staying logged in offline, 30-day expiry keeps unsent entries, shared phones, token refresh, server asleep |
| `screens/screens.test.tsx` | 9 | Egg, deaths, health and feed entry |
| `screens/core.test.tsx` | 11 | Login, setup, change PIN, Home (worker and manager), Sync screen |
| `screens/manager.test.tsx` | 8 | Record detail, corrections, delete, add flock, stage change, conflicts |
| `screens/settings.test.tsx` | 11 | Users, farm settings, feed types |

**Coverage:** 74.6 % of lines, 62.2 % of branches. The screens not covered by automated tests (Flocks list, Houses, History, More, Profile) were each opened and checked in the browser at 360 px (Section 5.3).

---

## 4. Requirements Traceability

✔ = passed. "S" = server test, "A" = phone app test, "B" = real browser check (Section 5).

### 4.1 Functional requirements

| ID | Requirement (short) | How it was tested | Result |
|---|---|---|---|
| FR-1.1 | One-time setup creates farm and owner | S: setup runs once, two at once make one owner · A: setup screen in 3 steps | ✔ |
| FR-1.2 | Phone + 4-digit PIN on big number buttons | S: login in any phone format · A: login on 4th digit · B: logged in by tapping keys | ✔ |
| FR-1.3 | Stays logged in 30 days, also offline | S: refresh and expiry · A: opens to Home with no internet; expiry keeps unsent entries · B: reload with no server | ✔ |
| FR-1.4 | Owner adds managers and workers; manager adds workers | S + A: users tests | ✔ |
| FR-1.5 | Temporary PIN changed at first login | S: blocked from normal routes · A: change-PIN screen, mismatch and wrong current PIN | ✔ |
| FR-1.6 | Deactivate an account | S: logged out at once · A: deactivate after confirming | ✔ |
| FR-1.7 | 5 wrong PINs → blocked 15 minutes | S: lock, unlock after window, reset after success · A: "Too many tries" message | ✔ |
| FR-2.1 | Farm record and feed tracking switch | S: farm tests · A: farm settings screen | ✔ |
| FR-2.2 | Houses with name and capacity | S: add, edit, unique names, workers read-only · B: houses screen opened and measured | ✔ |
| FR-3.1 | Flock details | S: flock tests · A: add flock | ✔ |
| FR-3.2 | Rearing → Laying → Closed | S: stage order · A: move to laying | ✔ |
| FR-3.3 | Live count = initial − losses | S: ignores deleted records · A + B: 500 → 497 offline | ✔ |
| FR-3.4 | Age in weeks | S + A: age calculation | ✔ |
| FR-3.5 | 18-week "move to Laying?" prompt | A: manager Home shows it and it opens the flock | ✔ |
| FR-3.6 | Closed flock read-only and hidden from entry | S: closed flock refuses entries and corrections · A: closed flock not offered on entry | ✔ |
| FR-4.1 | Flock + date + session | S + A: egg entry | ✔ |
| FR-4.2 | Pre-selects date, session, flock | A: offers the missing collection · B: Evening pre-selected in the afternoon | ✔ |
| FR-4.3 | Trays + loose eggs on number pad | A: 52 trays + 14 · B: 13 trays + 8 = 398 | ✔ |
| FR-4.4 | Stored as whole eggs | S: 1,574 stored · B: 398 in database | ✔ |
| FR-4.5 | One collection per flock, date, session | S: second refused / turned into conflict · A: shows who recorded it | ✔ |
| FR-4.6 | Warning if eggs > live birds, still saves | A: warning shown, record saved | ✔ |
| FR-4.7 | Today's totals on Home | S: totals per laying flock · B: Home shows 13 trays + 8, damaged 5 | ✔ |
| FR-4.8 | History, newest first, tappable | S: paging, worker 7-day limit · A: record detail · B: history screen | ✔ |
| FR-5.1 | Mortality record with cause | S + A: cause required, "Other" asks what happened | ✔ |
| FR-5.2 | Not more than live count | S: also for two at the same moment | ✔ |
| FR-5.3 | Live count updates at once, offline | A: before the server accepts · B: 497 with no server | ✔ |
| FR-6.1 | Health record fields | S: product required for vaccination and treatment | ✔ |
| FR-6.2 | Workers record observations only | S: refused on route and through sync · A: "Report a problem" | ✔ |
| FR-6.3 | Withdrawal warning on flock | S: shown only until it passes · A: shown on Home and from an unsent entry | ✔ |
| FR-7.1 | Owner switches feed tracking | S: owner only · A: switch saves | ✔ |
| FR-7.2 | Feed in kg, one decimal | S: bad quantities refused · A: number pad allows one decimal | ✔ |
| FR-7.3 | Feed types managed, 3 defaults | S: defaults, add, rename, retire · A: add feed type | ✔ |
| FR-7.4 | Several feed records a day | S: several feedings a day | ✔ |
| FR-8.1 | Every entry works offline after one login | B: full offline check (Section 5.1) | ✔ (see 4.3) |
| FR-8.2 | Saved on phone first, then sent | A: outbox in one step · B: "2 waiting" then synced | ✔ |
| FR-8.3 | Sync triggers | A: after saving, after settle delay, retry · B: on opening the app · Background Sync: Section 7 | ✔ / pending on Android |
| FR-8.4 | Phone-made IDs, resend never duplicates | S: resend = duplicate, same ID with different data refused | ✔ |
| FR-8.5 | Sync status always shown | A: Sync screen · B: Synced / 2 waiting chip | ✔ |
| FR-8.6 | Other phones' changes downloaded | S: pull paging and deletions · A: pull stores and removes rows | ✔ |
| FR-8.7 | Same session from two phones → conflict | S: conflict, keep or replace with reason · A: resolve screen | ✔ |
| FR-9.1 | Installable, full-screen | A: install card rules · B: manifest and service worker active · real install: Section 7 | ✔ / pending on phones |
| FR-9.2 | All text from language file | A: text tests · scan of all screens (two labels fixed, Section 6) | ✔ |
| FR-9.3 | Language preference per user | By review: saved on each user and applied by the app at login. Only English exists in Phase 1, so switching cannot be tried yet | ✔ by review |

### 4.2 Business rules

| ID | Rule | Tested by | Result |
|---|---|---|---|
| BR-1 | 1 tray = 30 eggs, as a setting | A: trays maths · S: eggs per tray 1–60 | ✔ |
| BR-2 | Stored as eggs, shown as trays + eggs | A: trays maths · B: 398 shown as 13 trays + 8 | ✔ |
| BR-3 | One collection per session (non-deleted) | S: delete frees the session | ✔ |
| BR-4 | Only laying flocks take eggs | S: refused for rearing | ✔ |
| BR-5 | Live birds never negative | S: refuses more than alive; start count cannot go below losses | ✔ |
| BR-6 | Worker entries final; manager corrects with reason and history | S: every record type, on routes and through sync · A: worker sees no buttons | ✔ |
| BR-7 | "Today" in East Africa Time | S + A: Kampala date, not UTC | ✔ |
| BR-8 | Soft delete only | S: deleted_at set, history kept, no delete route for history | ✔ |
| BR-9 | Money as whole UGX | Phase 2 (no money in Phase 1) | — |
| BR-10 | Feed kg, one decimal | S + A | ✔ |

### 4.3 Non-functional requirements

| ID | Requirement | Evidence | Result |
|---|---|---|---|
| NFR-1 | One egg collection in under 10 seconds | 8–10 taps and no typing (session, date and flock are pre-filled; the count depends on how many digits the numbers have). Not yet timed with a worker | ✔ by tap count; time with a worker in Step g |
| NFR-2 | 360 px, 48 × 48 px buttons, text ≥ 16 px | B: all 21 screens measured at 360 px. No page wider than the screen; every button and link at least 48 px after fixes. Inputs and main text 16 px or more; small labels 14 px (see note A) | ✔ with note A |
| NFR-3 | 100 % of Phase 1 features offline after first login | B: all daily entry and every screen work with no server. Admin actions need internet by design (see note B) | ✔ with note B |
| NFR-4 | Opens < 3 s; first download < 500 kB compressed | 180 kB compressed. Opened in 0.14 s from the phone's stored copy (on a laptop) | ✔; check on a low-cost phone in Step g |
| NFR-5 | Android Chrome and iOS 16.4+ | Tested in Chromium only so far | Pending (Section 7) |
| NFR-6 | No entry ever lost | A: logout refuses with unsent entries; another person cannot log in over them; 30-day expiry keeps them; refused entries kept with the reason · B: entries survived reload with no server | ✔ |
| NFR-7 | bcrypt, HTTPS, 15-min / 30-day tokens, rate limit, validation, server role checks | PINs hashed with bcrypt (`core/pin.ts`); S: PIN hashes never sent by any route or sync · S: tokens, refresh theft, roles, validation on every route · rate limit checked by hand: 120 requests a minute allowed, then "429 too many requests" · HTTPS: Step g | ✔; HTTPS in Step g |
| NFR-8 | Soft delete, audit fields, East Africa Time | S: deleted_at, created_by, device ID, correction history, Kampala dates | ✔ |
| NFR-9 | Free tiers | Step g | Pending |
| NFR-10 | Server sleep never makes users wait | A: a "waking up" page counts as no connection · B: the app worked with the server switched off | ✔ |
| NFR-11 | TypeScript, modules, /api/v1, Prisma migrations | Type check passes; every route under /api/v1; migrations in `server/prisma/migrations` | ✔ |
| NFR-12 | Extensible | Module folder per feature, sync handler per record type (API design Section 7) | ✔ by review |
| NFR-13 | Localisation (no hard-coded text; 1,574; 09 Dec 2026) | A: thousands separators and date format · screen scan | ✔ |

**Note A: text size.** NFR-2 says "text at least 16 px". The UI design (Step d, Section 2) refined this: main text and every input at least 16 px, small secondary labels (for example "trays" under a number, menu labels, the sync chip) 14 px. The app follows the UI design. The two documents should say the same thing; Section 8 suggests new wording for NFR-2.

**Note B: offline scope.** The UI design (Step d) made a few admin actions need internet: adding houses, flocks and users, farm settings, flock stage changes and resolving conflicts. Offline, their buttons are greyed out and say "Needs internet". All daily recording (eggs, deaths, health, feed), all viewing and manager corrections work offline. Section 8 suggests clearer wording for NFR-3 and FR-8.1.

---

## 5. Real Browser Checks

Done on the **production build** (`npm run build`, served by `vite preview`) with its service worker, in a Chromium browser set to a 360 × 740 px phone screen, against a separate server using the test database.

### 5.1 Offline check (FR-8.1, FR-8.2, FR-3.3, FR-5.3, NFR-3, NFR-6, NFR-10)

| # | Step | Expected | Seen |
|---|---|---|---|
| 1 | Log in as owner, wait for sync | Home, "Synced" | ✔ |
| 2 | Check the service worker | Active; all 10 app files stored | ✔ |
| 3 | **Stop both the API and the web server**, then reload | App still opens to Home, still logged in | ✔ |
| 4 | Record morning eggs: 13 trays, 8 loose, 5 damaged | "= 398 eggs", saved; Home shows 13 trays + 8 and "1 waiting" | ✔ |
| 5 | Record 3 deaths, cause Heat | Saved; "2 waiting" | ✔ |
| 6 | Open Flocks (full reload, still no server) | Live count 497 (was 500); entries still waiting | ✔ |
| 7 | Tap "Sync now" with no server | Entries stay waiting; message explains the server cannot be reached | ✖ → fixed (defect 1) |
| 8 | Start the servers again and open the app | Sends both; chip shows "Synced" | ✔ |
| 9 | Check the database | 1 egg collection (398 healthy, 5 damaged, Morning, today) and 1 deaths record (3, Heat), no duplicates | ✔ |

### 5.2 App update

A new build was published while the app was open. Home showed "A new version of the app is ready" with **Update now**. Tapping it loaded the new version, and the service worker took over without a manual reload. ✔

### 5.3 Screen sizes at 360 px (NFR-2)

All 21 screens were opened and measured: Home, egg / deaths / health entry, Flocks, flock detail, add flock, History, record detail, correct record, More, Sync, Users, add user, user detail, Houses, Feed types, Farm settings, Profile and Conflicts.

- No screen is wider than 360 px (no sideways scrolling).
- After the fixes in Section 6, every button, link, chip and switch is at least 48 × 48 px.
- No text is smaller than 14 px.

### 5.4 Speed and size (NFR-4)

| File | Compressed |
|---|---|
| Page (index.html) | 0.5 kB |
| App code | 172.0 kB |
| Styles | 5.5 kB |
| Update helper | 2.2 kB |
| **First download** | **≈ 180 kB** (limit 500 kB) |
| Service worker (loaded in the background) | 44.9 kB |

From the phone's stored copy, the page was ready in **0.14 s**. This was on a laptop. A low-cost phone will be slower, so this is checked again on a real phone in Step g.

---

## 6. Defects Found and Fixed

| # | Found by | Problem | Fix | Test added |
|---|---|---|---|---|
| 1 | Browser offline check | When the server could not be reached (Wi-Fi with no internet, or the free server asleep), the Sync screen said "Connected" and gave no reason why entries were still waiting. The message existed but only showed for a server error reply | Message now shows whenever the phone is online but the last sync failed | A: "explains why entries are still waiting when the server cannot be reached" |
| 2 | Size check at 360 px | Five tap targets under 48 px: sync chip (40 px), "Enter as trays" (40 px), feed tracking switch (36 px), "Farm settings" link on Feed types (19 px), close button on the offline banner (40 px) | Tap areas enlarged to 48 px; how they look is unchanged | Re-measured in browser |
| 3 | Screen tests | The 18-week "move to Laying?" prompt on Home could not be tapped, so the manager had to find the flock by hand | Prompt now opens the flock, where the stage is changed | A: manager Home |
| 4 | Screen tests | A new farm's Home said "Add your houses and flocks" with no button to do it | "Add flock" button added | A: "starts a new farm with a button to add the first flock" |
| 5 | Text scan | Two screen-reader labels ("Alerts", "Main") were written in the code instead of the language file | Moved to `en.json` | — |
| 6 | Coverage review | Corrections and deletes of deaths, health and feed records sent **through offline sync** had no test (only egg corrections did) | No code change needed; behaviour was correct | S: "corrects and deletes deaths, health and feed records the same way, keeping history" |
| 7 | Repeated test runs | One sync test failed about one run in three, only in the full run. A test that makes a sync fail left a real 5-second retry timer behind, which fired during a later test. Not a fault in the app (the engine's stop function already cleared it), but an unreliable test hides real failures | One helper now cancels every waiting sync, called by the engine when it stops and after every test | 11 full runs in a row passed |

### 6.1 Test reliability

After defect 7 was fixed, both suites passed 11 times in a row, with and without coverage. Before that fix, one entry-screen test also failed in two runs back to back. It has not failed since, and its error message was not captured, so its cause is not confirmed. If it comes back, its message will show which step timed out.

---

## 7. Still to Test on Real Phones (Step g)

These need the app on a public HTTPS address. Phones only allow installing and Background Sync over HTTPS, so they are done during deployment.

| Check | Phone | Covers |
|---|---|---|
| Install from the browser's own prompt; opens full-screen | Android, Chrome | FR-9.1, NFR-5 |
| Install with "Add to Home Screen" following the app's steps | iPhone, iOS 16.4 or newer, Safari | FR-9.1, NFR-5 |
| Save an entry in airplane mode, close the app, turn data back on: entry arrives **without opening the app** (Background Sync) | Android, Chrome | FR-8.3 (a) |
| Time a worker recording one collection | Any phone | NFR-1 |
| Open the app on a low-cost phone with mobile data | Low-cost Android | NFR-4 |
| Login cookie only sent over HTTPS | Both | NFR-7 |

---

## 8. Suggested Wording Changes (for approval)

These do not change the app; they make Step a match what Steps d and f agreed.

| ID | Current | Suggested |
|---|---|---|
| NFR-2 | "text at least 16 px" | "main text and all inputs at least 16 px; small secondary labels at least 14 px" |
| NFR-3 / FR-8.1 | "100 % of Phase 1 features work offline" / "Every screen and every entry works with no internet" | "Every screen and all daily recording (eggs, deaths, health, feed) and manager corrections work offline. Setup and admin actions (users, houses, flocks, farm settings, stage changes, resolving conflicts) need internet" |
