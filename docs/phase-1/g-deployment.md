# Phase 1 — Step g: Deployment

**Project:** Egg Farm Management System (PWA)
**Phase:** 1 — MVP
**Status:** Prepared and rehearsed. The two accounts and the first deploy are waiting for the owner (section 5).
**Date:** 10 December 2026

---

## 1. Hosting Chosen

The budget is $0 (NFR-9), and the free backend is allowed to sleep, because entries save on the phone first (NFR-10).

| Part                  | Service                                                 | Free plan (checked 10 Dec 2026)                                                                                                                                             | Why                                                                                                                    |
| --------------------- | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Phone app **and** API | **Render**, free web service, Frankfurt                 | Sleeps after 15 minutes with no visits and takes about a minute to wake. 750 hours a month per account, so **one** service can run all month (a 31-day month is 744 hours). | Builds straight from the GitHub repository on every push. Frankfurt is Render's closest region to Uganda.              |
| Database              | **Neon**, free PostgreSQL, AWS Frankfurt (eu-central-1) | 1 GB storage and 100 compute-hours a month per project. Sleeps after 5 minutes idle and wakes in under a second.                                                            | Render's own free database is deleted after 30 days, so it cannot hold farm records. Neon's free plan does not expire. |

**Why one service for both the app and the API.** The app calls the API at `/api/v1` on its own address. The 30-day login cookie is "strict same-site", so phones (especially iPhones) never send it to another address. Serving both from one address keeps login working everywhere, needs no CORS, and uses only one of Render's free services.

**What sleeping means for users.** After the app is installed, it opens straight from the phone even while the server sleeps. Entries save on the phone at once and sync in the background when the server wakes (about a minute). Only two moments need the server awake: a person's **first login** on a phone, and **admin actions** (users, houses, flocks, settings). Those can take up to about a minute after a quiet period.

**Alternatives considered:**

| Option                                                               | Why not chosen                                                                                                                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Render free PostgreSQL                                               | Deleted after 30 days.                                                                                                                                                                                   |
| Supabase free database                                               | Pauses after a week without use. A farm closed for a week would find its database paused.                                                                                                                |
| Separate static host (Netlify, Vercel, Cloudflare Pages) for the app | A third account, and the login cookie would need the host to forward `/api` to Render. Its time limits are shorter than Render's one-minute wake-up. No benefit, since first login needs the API anyway. |
| Keeping Render awake with a scheduled ping                           | Not needed (NFR-10). It also uses the same 750 free hours.                                                                                                                                               |

Render's documents say free services are not meant for production. For this farm, the trade-off is accepted under NFR-9 and NFR-10. Section 7 gives the paid upgrade if the wait ever becomes a problem.

---

## 2. How It Fits Together

```
 Phone (installed app, IndexedDB, outbox)
        │  HTTPS (Render certificate)
        ▼
 Render web service "egg-farm"  (Frankfurt, free)
   ├─ /            → phone app files (client/dist)
   ├─ /flocks/...  → app page (opens the right screen)
   └─ /api/v1/...  → Express API
        │  TLS (sslmode=require)
        ▼
 Neon PostgreSQL  (Frankfurt, free)
```

On every push to `main`, Render runs:

| Stage        | Command (from `render.yaml`)                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| Build        | `npm ci --include=dev && npm run build` (builds the API and the app)                                    |
| Start        | `npm run db:deploy -w server && npm run start -w server` (applies new database migrations, then starts) |
| Health check | `GET /api/v1/health`                                                                                    |

---

## 3. Changes Made for Deployment

| File                                       | Change                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/src/core/static.ts` (new)          | In production the API also serves the built app. Versioned files (`/assets/…`) are cached for a year. `index.html`, `sw.js` and the manifest are re-checked on every open, so phones find new versions. Icons are cached for a day. Any other path without a file extension returns the app page, so links and refreshes open the right screen. Missing files still give 404, and unknown API routes still give the JSON 404. |
| `server/src/app.ts`, `server/src/index.ts` | Response compression (Brotli or gzip) keeps downloads small on mobile data (NFR-4). The app is served only when `NODE_ENV=production` and `client/dist` exists; otherwise the server stays API-only.                                                                                                                                                                                                                          |
| `server/package.json`                      | Adds `compression` 1.8.2.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `server/src/core/static.test.ts` (new)     | 8 tests: app page, screen links, cache rules, service worker headers, compression, API untouched, missing files, API-only when the app is not built.                                                                                                                                                                                                                                                                          |
| `render.yaml` (new)                        | Render Blueprint: free plan (set on purpose, because the default is paid), Frankfurt, Node 24, build and start commands, health check, settings. `JWT_ACCESS_SECRET` is generated by Render. `DATABASE_URL` and `CORS_ORIGIN` are typed into Render's dashboard, never into the repository.                                                                                                                                   |
| `.claude/launch.json`                      | A `prod-rehearsal` entry runs the built server in production mode against the test database.                                                                                                                                                                                                                                                                                                                                  |

The server tests are now **179** (171 + 8), and all pass. The client tests are 87, and all pass.

---

## 4. Production Rehearsal (on the laptop)

The Render steps were run on the laptop, in production mode, against the separate test database:

| Check                                                        | Result                                                                                      |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Production build (API + app), then migrations                | ✔ No errors. 16 files stored on the phone for offline use (615 kB before compression).      |
| App served by the API at `/`                                 | ✔ It opened first-time setup on an empty database, so the API worked from the same address. |
| Security headers (Helmet content policy)                     | ✔ No blocked scripts, styles or service worker. The console was empty.                      |
| First-time setup → Home                                      | ✔                                                                                           |
| Login cookie (`Secure`, strict same-site) renews the session | ✔ `POST /auth/refresh` returned 200.                                                        |
| Cache rules                                                  | ✔ Page `no-cache`; assets `max-age=31536000, immutable`.                                    |
| Compression                                                  | ✔ Brotli (`content-encoding: br`).                                                          |
| Screen link `/flocks/abc` opened directly                    | ✔ 200, app page.                                                                            |
| Server stopped (like Render asleep), app reloaded            | ✔ Flocks screen opened from the phone's stored copy.                                        |

The test database was emptied afterwards. The development database was not touched.

---

## 5. Going Live — Steps for the Owner

Creating accounts, accepting terms and handling the database password must be done by you. Each step says what to look for.

### 5.1 Create the database (Neon)

1. Go to **neon.com** and sign up (signing up with GitHub is easiest). Accept the terms if you agree with them.
2. Create a project:
   - **Name:** `egg-farm`
   - **PostgreSQL version:** 17 (the same as on the laptop)
   - **Region:** AWS **Europe (Frankfurt)**
3. Open **Connect**. Turn **Connection pooling OFF**, so you get the _direct_ address: its host has **no** `-pooler` in it. Database migrations need the direct address.
4. Copy the connection string. It looks like `postgresql://USER:PASSWORD@ep-….eu-central-1.aws.neon.tech/neondb?sslmode=require`.
5. Keep it private. Do not paste it into chat, documents or GitHub. It goes only into Render, in step 5.2.

### 5.2 Create the web service (Render)

1. Go to **render.com** and sign up **with GitHub**. Allow Render to see the `egg-farm-system` repository.
2. Choose **New → Blueprint**, pick `Jesselija/egg-farm-system`, branch `main`. Render reads `render.yaml` and shows one free web service called `egg-farm`.
3. Render asks for the two values marked "fill in":
   - **DATABASE_URL:** paste the Neon direct connection string from 5.1.
   - **CORS_ORIGIN:** `https://egg-farm.onrender.com`. If Render gives the service a different address, change this setting to that address after the first deploy.
4. Check that the plan shows **Free**, then click **Apply**. The first build takes about 5 minutes. The log should end with "No pending migrations" or "applied", then "Egg Farm API listening".

### 5.3 Set up the farm straight away

1. Open the service address (for example `https://egg-farm.onrender.com`) on your phone.
2. Complete **first-time setup** at once. Until an owner exists, setup is open to anyone who finds the address. It locks itself as soon as you finish.
3. The live database starts empty. The "Majalija Farm" you tried on the laptop stays in the laptop's development database. Add your houses, flocks and users again on the live app.

### 5.4 Updates later

Every push to `main` on GitHub deploys automatically. Database changes run on start. Phones show **"New version ready"** and update when tapped.

---

## 6. Real-Phone Checks (from Step f, section 7)

These are done on the live HTTPS address after 5.3. Results go in the table:

| Check                                                                                                         | Phone                     | Covers                   | Result |
| ------------------------------------------------------------------------------------------------------------- | ------------------------- | ------------------------ | ------ |
| Install from Chrome's own prompt; opens full-screen                                                           | Android, Chrome           | FR-9.1, NFR-5            |        |
| Install with "Add to Home Screen" following the app's steps                                                   | iPhone, iOS 16.4+, Safari | FR-9.1, NFR-5            |        |
| Save an entry in airplane mode, close the app, turn data on: it arrives **without opening the app**           | Android, Chrome           | FR-8.3 (Background Sync) |        |
| Time a worker recording one collection                                                                        | Any phone                 | NFR-1 (< 10 s)           |        |
| Open the app on a low-cost phone with mobile data                                                             | Low-cost Android          | NFR-4 (< 3 s, < 500 kB)  |        |
| Address shows the padlock (HTTPS); login cookie marked Secure                                                 | Both                      | NFR-7                    |        |
| Open the app after 20+ minutes unused (server asleep): it opens at once; an entry syncs within about a minute | Any phone                 | NFR-10                   |        |

---

## 7. Limits, Risks and What To Watch

| Item                       | Detail                                                                                                 | What to do                                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Wake-up wait               | First login and admin actions can wait about a minute after 15 quiet minutes.                          | Accepted (NFR-10). If it bothers users, Render's Starter instance ($7 a month) never sleeps.                                           |
| Database size              | 1 GB free. Phase 1 rows are small; one flock adds about 730 egg rows a year. Years of records fit.     | Check usage on Neon's dashboard each month.                                                                                            |
| Compute hours              | 100 a month free. The database sleeps after 5 idle minutes, and the server sleeps after 15.            | Check usage on Neon's dashboard. If it ever runs out, the project pauses until the next month, but phones keep entries and sync later. |
| Backups                    | There is no backup screen until Phase 4 (in the Parking Lot).                                          | Until then, export the database monthly with Neon's tools, or run `pg_dump` from the laptop.                                           |
| Free-plan terms can change | These terms were checked on 10 Dec 2026.                                                               | Re-check render.com/docs/free and Neon's pricing page before relying on them.                                                          |
| Secrets                    | The database address and token secret live only in Render's settings. `.env` files are ignored by git. | Never commit them. Rotate both if they are ever shared.                                                                                |

---

## 8. Sources

- Render free tier limits: [Render Free Tier 2026 (Gregale)](https://gregale.dev/articles/does-render-free-tier-sleep), [Is Render Free? (2026)](https://justinmckelvey.com/blog/is-render-free); official page: render.com/docs/free
- Render Blueprint format: [Blueprint YAML Reference](https://render.com/docs/blueprint-spec)
- Neon free plan: [Neon FAQ — Free plan limits and quotas](https://neon.com/faqs/free-plan-limits-and-quotas), [How to make the most of Neon's Free plan](https://neon.com/blog/how-to-make-the-most-of-neons-free-plan)
