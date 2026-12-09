# Egg Farm Management System

A mobile-first, offline-first Progressive Web App for running a layer (egg) farm: daily egg collection, flocks, mortality, health and feed records, with sync between phones.

## Project structure

```
Egg Farm system/
├─ client/   React + Vite + TypeScript + Tailwind PWA (the phone app)
├─ server/   Express + TypeScript REST API with Prisma and PostgreSQL
└─ docs/     Phase documents, Parking Lot and the Project Report
```

## Requirements

- Node.js 22 or newer (`node -v`)
- PostgreSQL 17 running locally (installed with Homebrew: `brew services start postgresql@17`)

## Running locally

```bash
npm install            # installs both server and client
npm run dev:server     # API on http://localhost:4000
npm run dev:client     # app on http://localhost:5173
```

Each folder has its own `.env.example`. Copy it to `.env` and fill in the values before running.

## Documentation

| Document | Path |
|---|---|
| Phase 1 requirements | `docs/phase-1/a-requirements.md` |
| Phase 1 database design | `docs/phase-1/b-database-design.md` |
| Phase 1 API design | `docs/phase-1/c-api-design.md` |
| Phase 1 UI/UX design | `docs/phase-1/d-ui-ux-design.md` |
| Parking Lot | `docs/PARKING-LOT.md` |
