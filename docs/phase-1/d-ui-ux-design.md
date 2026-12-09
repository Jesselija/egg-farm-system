# Phase 1 — Step d: UI/UX Design

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Awaiting approval
**Date:** 9 December 2026

---

## 1. Design Principles

| # | Principle | What it means on screen |
|---|---|---|
| 1 | **360 px first** | Every screen is drawn for a 360 × 740 px phone. Larger screens show the same layout, centred, max 480 px wide. |
| 2 | **Thumb zone** | Main actions sit in the bottom half of the screen, where a thumb reaches while the other hand holds a tray. |
| 3 | **Big targets** | Minimum touch target 48 × 48 px; primary buttons 56 px tall; number-pad keys 64 px tall. 8 px minimum gap between targets. |
| 4 | **No typing for daily work** | Egg, mortality and feed entry use an on-screen number pad, chips and buttons. The phone keyboard is only needed for optional notes, names and reasons. |
| 5 | **Pre-filled defaults** | Date = today, session = by time of day, flock = only laying flock. The worker only enters numbers. |
| 6 | **Readable in sunlight** | High contrast (at least 4.5 : 1), dark text on white, large numbers (32–40 px for counts). |
| 7 | **Never colour alone** | Healthy/damaged and sync status always use colour **and** an icon **and** a word. |
| 8 | **Always show sync state** | A sync pill is visible on every screen. |
| 9 | **Confirm before final** | Because worker entries cannot be changed, every worker save shows a clear confirmation with the numbers in trays. |
| 10 | **Light on data** | System fonts (nothing to download), simple icons as inline SVG, no images. |

---

## 2. Visual Style

### 2.1 Colours (Tailwind palette)
| Role | Colour | Tailwind | Use |
|---|---|---|---|
| Primary | Deep green | `green-700` `#15803d` | Main buttons, active tab, header |
| Primary dark | | `green-800` `#166534` | Pressed state |
| Accent | Egg yolk amber | `amber-500` `#f59e0b` | Highlights, the central "Record" tab button |
| Healthy | Green | `green-600` + ✔ icon | Healthy eggs |
| Damaged | Red | `red-600` + ✖ icon | Damaged eggs, deaths |
| Warning | Amber | `amber-600` + ⚠ icon | Pending sync, withdrawal, alerts |
| Info | Blue | `sky-600` + ⓘ icon | Neutral notices |
| Text | | `slate-900` / `slate-600` | Main / secondary text |
| Background | | `slate-50` page, `white` cards | |

### 2.2 Typography
| Style | Size / weight | Use |
|---|---|---|
| Count XL | 40 px bold, tabular numbers | Number being typed on the pad |
| Count L | 28 px bold | Today's totals |
| Title | 20 px semibold | Screen titles |
| Body | 16 px | Everything else (never below 16 px for inputs, which also stops iPhone zooming in) |
| Small | 14 px | Secondary labels, timestamps |

Font: system stack (`system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`).

### 2.3 Number display rules
- Eggs always shown as **trays + eggs**: `52 trays + 14` with the total underneath in small text: `1,574 eggs`. Exactly whole trays: `52 trays`.
- Bird counts with thousands separators: `1,700 birds`.
- Dates: `Tue 09 Dec` on lists, `09 Dec 2026` on details. "Today" / "Yesterday" where it applies.
- Weight: `12.5 kg`.

---

## 3. Navigation

### 3.1 App shell
```
┌──────────────────────────────────┐
│ ▣ Egg Farm         ⏳ 2 waiting  │ ← Top bar: screen title + sync pill
├──────────────────────────────────┤
│                                  │
│          (screen content)        │
│                                  │
├──────────────────────────────────┤
│  ⌂       ▤      (＋)     ☰      │ ← Bottom tab bar (64 px)
│ Home   Flocks  Record   More     │
└──────────────────────────────────┘
```

| Tab | Owner / Manager | Worker |
|---|---|---|
| **Home** | Today's totals for all flocks + alerts | Big "Record eggs" button + today's progress |
| **Flocks** | All flocks, add/edit | Flocks (view only) |
| **(＋) Record** | Opens the Record sheet | Opens the Record sheet |
| **More** | History, Sync, Conflicts, Users, Houses, Feed types, Farm settings, Profile | History (7 days), Sync, Profile |

### 3.2 Sync pill (top right, every screen)
| State | Pill | Tap opens |
|---|---|---|
| All sent | `✔ Synced` (green) | Sync screen |
| Entries waiting | `⏳ 2 waiting` (amber) | Sync screen |
| Syncing now | `↻ Syncing…` (blue, spinning) | Sync screen |
| No internet | `⚡ Offline` (grey) | Sync screen |
| A rejected entry | `⚠ Check 1` (red) | Sync screen, problem shown first |

### 3.3 Offline banner
When offline, a thin grey strip under the top bar says: **"You're offline — entries are saved on this phone and will sync later."** It can be closed and returns at the next app open.

---

## 4. Screen List

| ID | Screen | Roles | Works offline |
|---|---|---|:-:|
| S-01 | Loading / start | all | ✔ |
| S-02 | First-time setup (2 steps) | owner (once) | ✖ |
| S-03 | Login | all | ✖ (first time) |
| S-04 | Change PIN | all | ✖ |
| S-05 | Home — worker | worker | ✔ |
| S-06 | Home — owner/manager | owner, manager | ✔ |
| S-07 | Record sheet (choose what to record) | all | ✔ |
| S-08 | Egg entry ★ | all | ✔ |
| S-09 | Egg confirmation | all | ✔ |
| S-10 | Mortality entry | all | ✔ |
| S-11 | Health entry | all (worker: observation only) | ✔ |
| S-12 | Feed entry (only when feed tracking is on) | all | ✔ |
| S-13 | Flocks list | all | ✔ |
| S-14 | Flock detail (tabs: Eggs · Deaths · Health · Feed) | all | ✔ |
| S-15 | Add / edit flock | owner, manager | ✖ |
| S-16 | Change flock stage (sheet) | owner, manager | ✖ |
| S-17 | Record detail (view one entry + correction history) | all (history: owner, manager) | ✔ |
| S-18 | Correct / delete record (reason required) | owner, manager | ✔ |
| S-19 | History (daily list per flock) | all (worker: 7 days) | ✔ |
| S-20 | Sync status | all | ✔ |
| S-21 | Conflicts review | owner, manager | ✔ (view) / ✔ (resolve is queued) |
| S-22 | More menu | all | ✔ |
| S-23 | Users list | owner, manager | ✖ |
| S-24 | Add / edit user, reset PIN | owner, manager | ✖ |
| S-25 | Houses list + add / edit | owner, manager | ✖ |
| S-26 | Feed types list + add / edit | owner, manager | ✖ |
| S-27 | Farm settings | owner | ✖ |
| S-28 | Profile (name, role, change PIN, log out, app version) | all | ✔ (log out needs internet to revoke) |
| S-29 | Install app prompt (Android button / iPhone instructions) | all | ✔ |

Screens marked ✖ show their button disabled with the label **"Needs internet"** while offline.

---

## 5. Wireframes

### S-03 Login
```
┌──────────────────────────────────┐
│                                  │
│              🥚                  │
│        Egg Farm Manager          │
│                                  │
│  Phone number                    │
│  ┌────────────────────────────┐  │
│  │ 07__ ___ ___               │  │ ← numeric keyboard
│  └────────────────────────────┘  │
│  PIN                             │
│  ┌────────────────────────────┐  │
│  │ ● ● ● ● ● ●            👁  │  │ ← numeric keyboard
│  └────────────────────────────┘  │
│                                  │
│  ┌────────────────────────────┐  │
│  │          Log in            │  │ ← 56 px, green
│  └────────────────────────────┘  │
│                                  │
│  Forgot PIN? Ask the farm        │
│  manager to reset it.            │
└──────────────────────────────────┘
```
- Phone field formats as you type (`0772 123 456`) and accepts `+256`.
- Errors appear under the button in red with ⚠: "Phone number or PIN is wrong." / "Too many tries. Try again in 14 minutes."

### S-04 Change PIN
Three PIN fields (current, new, repeat new) with the rule shown: "6–8 digits. Not 123456 or the same digit repeated." Button: **Save new PIN**. Shown automatically after the first login with a temporary PIN; the user cannot go anywhere else until it is done.

### S-05 Home — worker
```
┌──────────────────────────────────┐
│ Good morning, Sarah   ✔ Synced   │
├──────────────────────────────────┤
│ Tue 09 Dec · Layers 2026-A       │
│ 1,700 birds                      │
│                                  │
│  ┌────────────────────────────┐  │
│  │                            │  │
│  │    🥚  Record MORNING      │  │ ← 96 px tall, amber
│  │         eggs               │  │    session chosen by time
│  │                            │  │
│  └────────────────────────────┘  │
│                                  │
│  Today                           │
│  ┌────────────────────────────┐  │
│  │ Morning   ○ not yet        │  │
│  │ Evening   ○ not yet        │  │
│  └────────────────────────────┘  │
│                                  │
│  ┌────────────┐ ┌────────────┐   │
│  │ ✖ Record   │ │ ⓘ Report a │   │ ← 56 px secondary
│  │   deaths   │ │   problem  │   │    ("problem" = observation)
│  └────────────┘ └────────────┘   │
├──────────────────────────────────┤
│  ⌂       ▤      (＋)     ☰      │
└──────────────────────────────────┘
```
After the morning entry, the big button changes to **"Record EVENING eggs"** and the Today card shows:
```
│ Morning  ✔ 52 trays + 14  ✖ 9    │
│ Evening  ○ not yet               │
```
When both are done: big button becomes a green card **"✔ Both collections recorded today"**.

### S-06 Home — owner / manager
```
┌──────────────────────────────────┐
│ Today · Tue 09 Dec   ⏳ 1 waiting │
├──────────────────────────────────┤
│ ⚠ 1 conflict needs review     ›  │ ← alert list (only if any)
│ ⓘ Chicks 2026-12 is 18 weeks  ›  │
│   — move to Laying?              │
├──────────────────────────────────┤
│ Layers 2026-A · House 1          │
│ 1,700 birds · 56 wks             │
│ ┌──────────────────────────────┐ │
│ │ Healthy today   ✔            │ │
│ │ 98 trays + 2                 │ │ ← Count L
│ │ 2,942 eggs                   │ │
│ │ Damaged ✖ 17 eggs            │ │
│ ├──────────────────────────────┤ │
│ │ Morning ✔ 52 trays + 14 ✖ 9  │ │
│ │ Evening ✔ 46 trays + 18 ✖ 8  │ │
│ └──────────────────────────────┘ │
│                                  │
│ Chicks 2026-12 · House 2         │
│ 1,994 birds · 0 wks · Rearing    │
│ Deaths today: 2                  │
│                                  │
│ ┌──────────────────────────────┐ │
│ │      🥚 Record eggs           │ │
│ └──────────────────────────────┘ │
├──────────────────────────────────┤
│  ⌂       ▤      (＋)     ☰      │
└──────────────────────────────────┘
```
Alerts shown (only when they apply): pending conflicts · rejected sync entries · flock reached 18 weeks · egg withdrawal in force · "Morning eggs not recorded yet" after 11:00 · "Evening eggs not recorded yet" after 19:00.

### S-07 Record sheet
A bottom sheet that slides up from the (＋) tab:
```
├──────────────────────────────────┤
│  What do you want to record?     │
│ ┌──────────────┐┌──────────────┐ │
│ │     🥚       ││      ✖       │ │
│ │    Eggs      ││   Deaths     │ │ ← 2 × 2 grid
│ └──────────────┘└──────────────┘ │    of 96 px tiles
│ ┌──────────────┐┌──────────────┐ │
│ │     ✚        ││     🌾       │ │
│ │   Health     ││    Feed      │ │ ← Feed tile only when
│ └──────────────┘└──────────────┘ │    feed tracking is on
│            Cancel                │
└──────────────────────────────────┘
```
Worker sees "Health" labelled **"Report a problem"**.

### S-08 Egg entry ★ (the 10-second screen)
```
┌──────────────────────────────────┐
│ ←  Record eggs       ✔ Synced    │
├──────────────────────────────────┤
│ [Layers 2026-A ▾]                │ ← flock chip (hidden if only 1)
│ ┌─────────┬─────────┐ ┌────────┐ │
│ │ MORNING │ Evening │ │ Today ▾│ │ ← session toggle + date chip
│ └─────────┴─────────┘ └────────┘ │
│                                  │
│ ✔ HEALTHY                        │
│ ┌──────────────┐ ┌─────────────┐ │
│ │ 52        ▮  │ │ 14          │ │ ← active field outlined green
│ │ trays        │ │ loose eggs  │ │
│ └──────────────┘ └─────────────┘ │
│ = 1,574 eggs                     │
│                                  │
│ ✖ DAMAGED                        │
│ ┌──────────────────────────────┐ │
│ │ 9                     eggs   │ │
│ └──────────────────────────────┘ │
│ ┌──────────┬──────────┬────────┐ │
│ │    1     │    2     │   3    │ │
│ ├──────────┼──────────┼────────┤ │
│ │    4     │    5     │   6    │ │ ← on-screen pad, 64 px keys
│ ├──────────┼──────────┼────────┤ │
│ │    7     │    8     │   9    │ │
│ ├──────────┼──────────┼────────┤ │
│ │    ⌫     │    0     │ Next → │ │
│ └──────────┴──────────┴────────┘ │
│ ┌──────────────────────────────┐ │
│ │            Save              │ │ ← 56 px, green
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```
Behaviour:
- Opens with **Healthy trays** active. **Next →** moves trays → loose eggs → damaged. Tapping a field also selects it.
- Loose eggs accepts 0–29. Typing 30 or more shows "Max 29 — that's another tray" and does not accept the digit.
- Damaged has a small link "Enter as trays" for big breakages (switches to trays + eggs like healthy).
- The live total `= 1,574 eggs` updates on every key.
- Date chip options: **Today**, **Yesterday**, **2 days ago**, **3 days ago** (worker limit). Owner/manager also get "Pick a date…".
- If this flock + date + session already exists: the Save button is replaced by a notice — worker: *"Morning already recorded by Sarah at 07:42. Ask the manager if it needs correcting."*; manager: *"Morning already recorded — Open to correct ›"*.
- Optional notes: a small "＋ Add note" link above Save (opens the keyboard only if tapped).
- Warning (not blocking) if healthy + damaged > live birds: *"More eggs than birds (1,700). Check the numbers."*

**Timing (worker, typical morning):**

| Action | Taps |
|---|---|
| Home → "Record MORNING eggs" | 1 |
| Type trays `5` `2` → Next | 3 |
| Type loose `1` `4` → Next | 3 |
| Type damaged `9` | 1 |
| Save → Confirm | 2 |
| **Total** | **10 taps ≈ 7–9 seconds** |

### S-09 Egg confirmation (bottom sheet)
```
├──────────────────────────────────┤
│  Save this collection?           │
│                                  │
│  Layers 2026-A · Morning         │
│  Tue 09 Dec                      │
│                                  │
│  ✔ Healthy   52 trays + 14       │ ← Count L
│              (1,574 eggs)        │
│  ✖ Damaged   9 eggs              │
│                                  │
│  ⚠ You can't change this after   │ ← shown to workers only
│    saving.                       │
│ ┌──────────────┐┌──────────────┐ │
│ │  ← Go back   ││  ✔ Save      │ │
│ └──────────────┘└──────────────┘ │
└──────────────────────────────────┘
```
After saving: phone vibrates briefly (Android), a toast shows **"✔ Morning saved"**, and the app returns to Home.

### S-10 Mortality entry
```
┌──────────────────────────────────┐
│ ←  Record deaths     ✔ Synced    │
├──────────────────────────────────┤
│ Flock                            │
│ [Layers 2026-A] [Chicks 2026-12] │ ← chips, all non-closed flocks
│ Date  [Today ▾]                  │
│                                  │
│ How many birds?                  │
│ ┌────┐   ┌──────────┐   ┌────┐   │
│ │ −  │   │    3     │   │ ＋ │   │ ← stepper; tap number for pad
│ └────┘   └──────────┘   └────┘   │
│ 1,700 alive                      │
│                                  │
│ ┌─────────┐┌─────────┐           │
│ │ ✖ Died  ││  Culled │           │ ← type toggle
│ └─────────┘└─────────┘           │
│ Cause                            │
│ [Disease] [Heat] [Predator]      │ ← chips
│ [Injury] [Unknown] [Other]       │
│ ＋ Add note                      │
│ ┌──────────────────────────────┐ │
│ │            Save              │ │
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```
Confirmation sheet like S-09: *"3 birds died (Heat) — Layers 2026-A. Alive after: 1,697."* "Other" cause makes the note required.

### S-11 Health entry
- **Owner/manager:** type chips **Vaccination · Treatment · Observation · Vet visit**, then flock, date, product (text with suggestions from past entries), dose, method chips, "Eggs must not be sold until" date (optional), notes.
- **Worker ("Report a problem"):** flock chips, date, a large notes box with quick-fill chips: *Not eating · Coughing · Diarrhoea · Weak birds · Low water · Other*. Tapping a chip adds the words to the note.

### S-12 Feed entry (only when feed tracking is on)
Flock chips → feed type chips (Chick Mash · Growers Mash · Layers Mash) → kilograms on the number pad with a decimal key (`12.5 kg`) → Save → confirm. Quick-add buttons **＋25 kg** and **＋50 kg** for whole bags.

### S-13 Flocks list
```
┌──────────────────────────────────┐
│ Flocks               ✔ Synced    │
├──────────────────────────────────┤
│ [Active] [Closed]                │
│ ┌──────────────────────────────┐ │
│ │ Layers 2026-A       LAYING   │ │
│ │ House 1 · 56 weeks           │ │
│ │ 1,700 birds                › │ │
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │ Chicks 2026-12     REARING   │ │
│ │ House 2 · 0 weeks            │ │
│ │ 1,994 birds                › │ │
│ └──────────────────────────────┘ │
│                                  │
│ ┌──────────────────────────────┐ │
│ │        ＋ Add flock          │ │ ← owner/manager only
│ └──────────────────────────────┘ │
└──────────────────────────────────┘
```
A flock under egg withdrawal shows an amber line: **"⚠ No egg sales until 14 Dec"**.

### S-14 Flock detail
```
┌──────────────────────────────────┐
│ ←  Layers 2026-A     ✔ Synced    │
├──────────────────────────────────┤
│ LAYING · House 1 · Lohmann Brown │
│ ┌──────────┐┌──────────┐┌──────┐ │
│ │  1,700   ││ 56 wks   ││  50  │ │ ← stat tiles
│ │  alive   ││  age     ││ lost │ │
│ └──────────┘└──────────┘└──────┘ │
│ Started 1,750 · Placed 02 Mar    │
│                                  │
│ [Eggs] [Deaths] [Health] [Feed]  │ ← tabs
│ ─────                            │
│ Today        98 tr + 2   ✖ 17    │
│ Mon 08 Dec   97 tr + 11  ✖ 21  › │
│ Sun 07 Dec   99 tr + 5   ✖ 12  › │
│ Sat 06 Dec   96 tr + 28  ✖ 19  › │
│ …                                │
│                                  │
│ [ Edit ]  [ Change stage ]       │ ← owner/manager only
└──────────────────────────────────┘
```
Tapping a day opens its two sessions; tapping a session opens S-17.

### S-15 Add / edit flock
Form fields: Name/code · House (chips) · Placement date · Age at placement in weeks (stepper, 0 = day-old) · Number of birds (number pad) · Stage (Rearing / Laying) · Breed (optional) · Source (optional) · Notes (optional). Editing *number of birds* or *placement date* asks for a reason.

### S-16 Change stage (bottom sheet)
Shows the allowed next stages only (e.g. Rearing → **Move to Laying** / **Close flock**). Closing asks for a reason ("Sold as spent hens", "Culled — disease", etc.).

### S-17 Record detail
```
┌──────────────────────────────────┐
│ ←  Morning eggs      ✔ Synced    │
├──────────────────────────────────┤
│ Layers 2026-A · Tue 09 Dec       │
│                                  │
│ ✔ Healthy  53 trays + 14         │
│            (1,604 eggs)          │
│ ✖ Damaged  9 eggs                │
│                                  │
│ Recorded by Sarah · 07:42        │
│ ✎ Corrected by Manager · 09:15   │
│                                  │
│ Correction history               │ ← owner/manager only
│ ┌──────────────────────────────┐ │
│ │ 09:15 · Manager              │ │
│ │ Healthy 1,574 → 1,604        │ │
│ │ "Worker miscounted one tray" │ │
│ └──────────────────────────────┘ │
│                                  │
│ [ ✎ Correct ]   [ 🗑 Delete ]    │ ← owner/manager only
└──────────────────────────────────┘
```
Workers see the record and "Recorded by / Corrected by" lines, but no buttons and no history box.

### S-18 Correct / delete record
- **Correct:** same layout as the entry screen, pre-filled, plus a required **Reason** box (minimum 5 characters) above Save. Save is disabled until a reason is typed.
- **Delete:** confirmation sheet with a required reason: *"Delete this Morning entry? It will be hidden from totals but kept in the history."*

### S-20 Sync status
```
┌──────────────────────────────────┐
│ ←  Sync              ⏳ 2 waiting │
├──────────────────────────────────┤
│ Last synced: today 07:40         │
│ Internet: ✔ Connected            │
│                                  │
│ ┌──────────────────────────────┐ │
│ │        ↻ Sync now            │ │
│ └──────────────────────────────┘ │
│                                  │
│ ⚠ Problems (1)                   │
│ ┌──────────────────────────────┐ │
│ │ Deaths · Chicks 2026-12      │ │
│ │ "More birds than are alive"  │ │
│ │ [ Fix ]        [ Discard ]   │ │
│ └──────────────────────────────┘ │
│ ⏳ Waiting to send (1)           │
│ ┌──────────────────────────────┐ │
│ │ Evening eggs · 46 trays + 18 │ │
│ └──────────────────────────────┘ │
│                                  │
│ This phone: 7d1f…5f41            │
└──────────────────────────────────┘
```
Workers see **[ OK, discard ]** only on their own rejected entries (no Fix, since workers cannot change entries).

### S-21 Conflicts review (owner/manager)
```
┌──────────────────────────────────┐
│ ←  Review conflict               │
├──────────────────────────────────┤
│ Layers 2026-A · Morning · 09 Dec │
│ Two entries were made offline.   │
│                                  │
│ ┌──────────────────────────────┐ │
│ │ SAVED FIRST · Sarah 07:42    │ │
│ │ ✔ 52 trays + 14   ✖ 9        │ │
│ └──────────────────────────────┘ │
│ ┌──────────────────────────────┐ │
│ │ SENT LATER · Manager 07:55   │ │
│ │ ✔ 53 trays + 0    ✖ 6        │ │
│ └──────────────────────────────┘ │
│ Reason (required)                │
│ ┌──────────────────────────────┐ │
│ │                              │ │
│ └──────────────────────────────┘ │
│ ┌──────────────┐┌──────────────┐ │
│ │ Keep first   ││ Use later    │ │
│ └──────────────┘└──────────────┘ │
└──────────────────────────────────┘
```

### S-22 More menu
List rows, 56 px each, with icons: **History · Sync · Conflicts (badge) · Users · Houses · Feed types · Farm settings · Profile · Install app**. Rows the user's role cannot use are not shown.

### S-23 / S-24 Users
List of users with role badge, "Active / Inactive", and "Last synced 2 h ago". Add-user form: Full name · Phone · Role (chips; manager sees Worker only) · Temporary PIN (with a "Generate" button that fills 6 random digits and shows them large so they can be told to the worker). User detail has **Reset PIN** and **Deactivate**.

### S-27 Farm settings (owner)
Farm name · Eggs per tray (30) · **Feed tracking** on/off switch with the explanation "Turn on when you are ready to record feed given each day." · Language (English — more languages later, shown disabled).

### S-29 Install prompt
- **Android:** a card on Home after the second visit: "Install Egg Farm on your phone for quick access — [Install]". Uses the browser's install prompt.
- **iPhone:** the same card opens instructions with pictures: "Tap Share ⬆ then 'Add to Home Screen'". Not shown again once installed or dismissed twice.

---

## 6. Screen States

| State | Design |
|---|---|
| **Loading** | Grey placeholder blocks in the shape of the content (no spinners for local data — it loads instantly from the phone). |
| **Empty** | Simple icon + one sentence + action. Flocks: "No flocks yet. Add your first flock." Eggs today: "No eggs recorded yet today." |
| **Offline** | Sync pill `⚡ Offline` + banner (Section 3.3); online-only buttons disabled with "Needs internet". |
| **Saving** | Button shows a spinner and is disabled to stop double taps. Local saves finish in under 0.2 s. |
| **Success** | Toast at the bottom for 2 s: "✔ Morning saved". |
| **Validation error** | Red text with ⚠ directly under the field; the field gets a red border. |
| **Server/sync error** | Shown on the Sync screen and as a red sync pill — never as a blocking pop-up during daily entry. |
| **Session expired** | After 30 days or deactivation: "Please log in again. Your unsent entries are safe on this phone." |

---

## 7. Reusable Components

| Component | Used in |
|---|---|
| `AppShell` (top bar + bottom tabs) | All logged-in screens |
| `SyncPill`, `OfflineBanner` | Top bar |
| `BigButton` (primary / secondary / danger) | All |
| `NumberPad` (with optional decimal key) | Eggs, mortality, feed, flock count |
| `TrayEggInput` (trays + loose eggs, max 29 loose) | Eggs entry and correction |
| `Stepper` (− number ＋) | Mortality, flock age |
| `SegmentedControl` | Session, mortality type |
| `ChipGroup` (single select) | Flock, cause, feed type, date |
| `DateChip` (Today / Yesterday / 2 / 3 days ago / Pick) | All entry screens |
| `BottomSheet` | Record sheet, confirmations, stage change |
| `ConfirmSheet` | Worker confirmations |
| `ReasonField` | Corrections, deletes, conflicts |
| `Toast` | Success messages |
| `StatTile`, `Card`, `Badge`, `EmptyState`, `Skeleton` | Lists and dashboards |

---

## 8. Accessibility and Language

- Every button and input has a text label (screen readers read "Healthy trays, 52").
- Contrast at least 4.5 : 1 for text, 3 : 1 for icons and borders.
- Focus is visible (green outline) for users with a keyboard or accessibility tools.
- Respects the phone's "reduce motion" setting (no sliding animations).
- Text can grow to 200% with the phone's font-size setting without breaking layouts.
- **All text comes from the English language file** (`src/i18n/en.json`), with keys such as `eggs.entry.title`, `eggs.healthy`, `sync.waiting` (with plural forms, e.g. "1 waiting" / "2 waiting"). Numbers and dates are formatted with the `en-UG` locale. Layouts leave room for longer words, since many languages are longer than English.

---

## 9. User Flows (summary)

| Flow | Steps |
|---|---|
| **First run (owner)** | Open app → Setup step 1 (farm name) → step 2 (your name, phone, PIN) → Home → prompt: "Add your houses and flocks" → Houses → Flocks → Users (add manager and worker) |
| **Worker first login** | Login with temporary PIN → Change PIN → Home → Install prompt |
| **Morning eggs (worker)** | Home → Record MORNING eggs → trays, loose, damaged → Save → Confirm → Home (10 taps) |
| **Record deaths** | (＋) → Deaths → flock → number → type → cause → Save → Confirm |
| **Manager correction** | Flocks → flock → day → session → Correct → change numbers + reason → Save |
| **Resolve conflict** | Home alert → Review conflict → choose + reason |
| **Move chicks to laying** | Home alert "18 weeks" → Change stage → Move to Laying |
| **Turn on feed tracking** | More → Farm settings → Feed tracking ON → Feed tile appears in Record sheet |
