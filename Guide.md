# Saagi SyncCampus

Student concern management and decision support for the ISBAT University Guild. Final-year DSE project (Atwijukire Gilbert). Must stay **PHP** (lecturer's requirement).

## Stack
- `frontend/`: plain HTML/CSS/JS PWA, no build step. Student site `/`, staff `/staff/`, admin `/admin/` (staff/admin are not linked from the student site).
- `backend/`: framework-free PHP 8 JSON API, PSR-4 `SyncCampus\` → `backend/src/`, PDO. Runs on PostgreSQL (Neon, production) and MySQL (XAMPP) from the same code.
- Deploy: Vercel serves `frontend/` and rewrites `/api/*` to Render (`frontend/vercel.json`); Render builds `backend/Dockerfile` (`render.yaml`); Neon hosts Postgres. See `DEPLOYMENT.md`.

## Layout
- `backend/src/routes.php`: every API route. `Controller/` per area; `Service/` multi-table workflows; `Engine/` pure decision rules.
- `backend/src/Engine/Rules.php`: every weight and threshold (priority weights, level bands, similarity thresholds, delegate weights, escalation hours). Change numbers here, not in the engines.
- `backend/database/schema.pgsql.sql` and `schema.mysql.sql`: keep both in sync.
- `backend/bin/`: `migrate.php`, `escalate.php` (cron), `seed-demo.php`.

## Commands
- Unit tests: `php backend/tests/engines_test.php` (24 checks; must all pass).
- Local server (frontend + API on one port): `php -S localhost:8000 backend/dev-router.php` with `DATABASE_URL` set.
- Local Postgres: Docker container `synccampus-demo-db` on port 55440. Demo accounts use `@demo.local` emails.

## Gotchas
- Neon's pooler drops named prepared statements: PostgreSQL connections use `PDO::PGSQL_ATTR_DISABLE_PREPARES`; for `*.neon.tech` hosts `Db` adds `options=endpoint=...` and drops `channel_binding`. Don't remove these.
- Vercel Hobby only deploys commits authored by `Gilbert-Saagi`; the repo-local git identity is set for that.
- Never commit `backend/.env`, database URLs or secrets (the repo is public). `.gitignore` also excludes `*.docx`, `*.pdf`, `*.doc`.
- Staff auth: password sign-in creates the primary device session; other devices link with a 10-minute one-time code. Several accounts can be signed in on one browser.
