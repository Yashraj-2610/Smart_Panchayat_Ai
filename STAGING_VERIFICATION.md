# Staging Verification — Smart Panchayat AI

Status date: 14 December 2026. Nothing was committed, pushed or deployed.

## Confirmed production environment (read-only probes, 14 Dec 2026)

Production backend: `https://panchayat-backend-adyy.onrender.com`

| Probe | Result |
| --- | --- |
| `GET /health` | `200` `{"status":"healthy","version":"1.0.0","database":"healthy (8 tables)"}` |
| `GET /` | `200`, project metadata only |
| `GET /openapi.json` | `200`, 34 paths |
| `GET /health` with `Origin: https://smart-panchayat-web-staging.onrender.com` | `access-control-allow-origin: *` |

What this proves, and what it does not:

- Production answers and its database is reachable. **It runs the old backend.** The new code needs
  10 tables (`issue_updates`, `gram_sabha_meetings` are new); production reports 8.
- Production has no `/api/v1/sarpanch/issues`, `/sarpanch/households`, `/sarpanch/gram-sabha`,
  `/sarpanch/activity` or `/household/wards`. The React app calls all of them.
- Production sends `access-control-allow-origin: *`. The new backend refuses to start with `*`
  in production, so production is not running this branch.
- Conclusion: **the React staging build must not point at production**, and the new backend must
  not start on the production database. Startup is additive but it would create 2 tables and
  3 columns in production.

NOT VERIFIED: the Render service name, plan, region, Blueprint status and environment variables
of production. These need dashboard access.

This file has two parts:

- **A. Staging deployment checklist** — exact values to enter in Render and Supabase.
- **B. Verification results** — what was actually run, and what is still unverified.

---

## A. Staging deployment checklist

### 1. Render service names and public URLs

`render.yaml` declares two services:

| Service | Type | Name in `render.yaml` | Expected URL |
| --- | --- | --- | --- |
| Backend API | Python web | `panchayat-backend` | `https://panchayat-backend.onrender.com` |
| Web app | Static site | `smart-panchayat-web` | `https://smart-panchayat-web.onrender.com` |

**Probe results (14 Dec 2026):**

| Host | Result |
| --- | --- |
| `panchayat-backend-adyy.onrender.com` | **Live**, `200` on `/health` (production, 8 tables) |
| `panchayat-backend.onrender.com` | TLS connects, then no HTTP response after 45 s |
| `smart-panchayat-web.onrender.com` | `404`, `x-render-routing: no-server` |
| `panchayat-backend-staging.onrender.com` | `404`, `x-render-routing: no-server` |
| `smart-panchayat-web-staging.onrender.com` | `404`, `x-render-routing: no-server` |

Reading:

- The live production host has an extra `-adyy` suffix. Render adds a random suffix when a
  subdomain name is already taken. So the name `panchayat-backend` in `render.yaml` does **not**
  match the live URL, and its subdomain belongs to someone else.
- The two `-staging` hosts return `no-server`. They are free **as hostnames**. Render checks the
  hostname again at creation, so the final URL can still get a suffix. Confirm it after creation.
- `panchayat-backend.onrender.com` accepts TLS and then sends nothing. Do not use it. It is not
  production and it is not staging.

So the names in `render.yaml` are **not confirmed live**. Confirm the real names in the Render
dashboard before you create anything. A second service with the same name cannot be created.

Proposed staging names (keep production untouched):

| Service | Staging name | Staging URL |
| --- | --- | --- |
| Backend API | `panchayat-backend-staging` | `https://panchayat-backend-staging.onrender.com` |
| Web app | `smart-panchayat-web-staging` | `https://smart-panchayat-web-staging.onrender.com` |

Staging service configuration (copy of `render.yaml`, with changed names):

| Setting | Backend | Web app |
| --- | --- | --- |
| Type | Web service | Static site |
| Runtime | Python | Static |
| Name | `panchayat-backend-staging` | `smart-panchayat-web-staging` |
| Region | Singapore | Singapore |
| Plan | Free | Free |
| Branch | `freebuff/7ba6ea8cc07da6c9c7007833` | same |
| Root directory | repository root | repository root |
| Build command | `pip install -r backend/requirements.txt` | `cd web && npm ci && npm run build` |
| Start command | `python backend/init_db.py && uvicorn backend.app.main:app --host 0.0.0.0 --port $PORT` | none (static) |
| Health check path | `/health` | none |
| Publish path | none | `web/dist` |
| Rewrite | none | `/*` → `/index.html` |

**Blueprint risk:** do not click **Apply** on a blueprint that contains `panchayat-backend`. With a
manual production service, Render would try to create a second service with that name.
`render.staging.yaml` now exists in the repository. It holds only the two `-staging` services and
the explicit feature branch. Use it, or create both services by hand. Do not sync either blueprint.

### 2. Backend `ALLOWED_ORIGINS` (exact value)

For staging, with the names above:

```
https://smart-panchayat-web-staging.onrender.com
```

Add the Streamlit staging origin only if you also run it:

```
https://smart-panchayat-web-staging.onrender.com,https://<your-app>.streamlit.app
```

Rules enforced at startup (`backend/app/core/config.py`):

- Comma-separated, no wildcard.
- `https` only, no path, no query.
- Trailing slashes are removed.
- Empty, `*`, `http://`, `localhost`, `127.0.0.1` or a path stops the backend in production.

### 3. `VITE_API_BASE_URL` (build time)

```
https://panchayat-backend-staging.onrender.com/api/v1
```

- Read at build time only. Changing it needs a new static-site deploy.
- The build fails when the value is missing, not absolute, not `https` (outside localhost),
  has a query or hash, or does not end with `/api/v1`.
- The app never falls back to the static site's own origin in production.

### 4. Is the current backend Blueprint-managed or manual?

**Not verifiable from outside the Render account.** Use one of these checks:

1. Render Dashboard → the backend service → **Settings**. A Blueprint-managed service shows
   the blueprint/repository link and "Managed by Blueprint". A manual service does not.
2. Render Dashboard → **Blueprints**. If a blueprint for this repository is listed and it owns
   the backend, the service is Blueprint-managed.
3. Service → **Events**. A Blueprint sync shows "Blueprint sync" events.

Why it matters: if the existing backend was created **manually**, adding `render.yaml` and
clicking **Apply** on a Blueprint makes Render try to create a **second** service named
`panchayat-backend`. For staging, either:

- create the two staging services manually (recommended, safest), or
- use a separate blueprint file (for example `render.staging.yaml`) with the `-staging` names.

### 5. Can the new frontend deploy without replacing the backend?

**Yes.** The static site is a separate Render service. It shares only two things with the backend:

1. `VITE_API_BASE_URL` — baked into the build.
2. `ALLOWED_ORIGINS` on the backend — must list the static site origin. Changing it restarts
   the backend, but does not change code, schema or data.

Deploying the static site does not touch the backend, the database, the Streamlit portals or
existing accounts. The backend keeps serving `/api/v1` for the Streamlit apps.

### 6. Environment variables and secrets (names only, no values)

Backend (`panchayat-backend-staging`):

| Name | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | Staging Supabase URI. Never the production URI. |
| `EXPECTED_DATABASE_HOST` | Yes | Staging database host. Startup fails when the host of `DATABASE_URL` differs. |
| `EXPECTED_SUPABASE_PROJECT_REF` | Yes | Staging Supabase project reference. |
| `FORBIDDEN_SUPABASE_PROJECT_REFS` | Yes | Production project reference. Always refused, in every environment. |
| `SECRET_KEY` | Yes | 32+ characters. Render can generate it. |
| `SEED_API_KEY` | Yes | Protects `/seed-database` and `/seed-demo-data`. |
| `DEFAULT_SARPANCH_PASSWORD` | Yes | Creates the `sarpanch` account on first start. |
| `DEFAULT_ADMIN_PASSWORD` | Optional | Creates the `admin` account. |
| `DEFAULT_RESIDENT_PASSWORD` | Optional | Creates a demo `resident` account. |
| `ENVIRONMENT` | Yes | `production` for staging (tests the production guards). |
| `DEBUG` | Yes | `False`. |
| `ALLOWED_ORIGINS` | Yes | Exact static-site origin, see item 2. |
| `VILLAGE_NAME`, `DISTRICT`, `STATE` | Optional | Display only. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` | Optional | Only for LLM-backed text. The six agents run without them. |

Static site (`smart-panchayat-web-staging`):

| Name | Required | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Yes | See item 3. Build time only. |

Do not paste secret values into the repository, a commit, a log or a chat message.

---

## B. PostgreSQL staging (disposable Supabase project)

Use a **new** Supabase project, for example `smart-panchayat-staging`. Do not point staging at
the production project.

1. Supabase → **New project** → region close to the Render region (Singapore) → strong password.
2. **Project Settings → Database → Connection string → URI** → copy the **Session pooler** URI
   (port `5432`). URL-encode special characters in the password.
3. Set it as `DATABASE_URL` on the **staging** Render service only.
4. Run the verification script from a machine that can reach the database:

```bash
DATABASE_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres" \
ENVIRONMENT=staging \
SECRET_KEY="<32+ char secret>" \
python scripts/verify_staging_db.py --confirm-staging
```

The script is non-destructive. It:

- prints the target host and database (password masked) and stops without `--confirm-staging`;
- records row counts of `households`, `family_members`, `issues`, `ai_recommendations`,
  `users`, `wards`, `schemes`, `audit_logs`;
- runs the real startup path (`initialize_application_database`): `create_all`, the additive
  `ALTER TABLE` steps, reference-data seeding;
- checks `issue_updates` and `gram_sabha_meetings` exist;
- checks `households.owner_user_id`, `issues.assigned_to`, `issues.resolution_notes` exist;
- checks the `issue_updates.issue_id` foreign key is `ON DELETE CASCADE`;
- inserts one synthetic issue with two timeline rows, deletes the issue, and confirms the
  database removed the timeline rows;
- runs household-type and issue-status enum filters;
- deletes its synthetic rows and compares the counts with the start.

Demo reset is opt-in and destructive:

```bash
... python scripts/verify_staging_db.py --confirm-staging --demo-reset
```

It refuses when `ENVIRONMENT=production`, and refuses when the database holds households whose
ID does not start with `HH-W` (that is, non-demo records). Run it only on the disposable
staging database.

Rollback: delete the Supabase project. Nothing else is touched.

---

## C. Verification results

### C1. PostgreSQL migration (real PostgreSQL 16.2, local)

Built a pre-hardening database from commit `2193290` with synthetic users, one household,
two family members, one issue, one recommendation, one scheme and six wards, then removed
`households.owner_user_id`, `issues.assigned_to` and `issues.resolution_notes` to simulate an
older production schema.

| Check | Result |
| --- | --- |
| Startup on the old schema | Pass — added 3 columns, created 2 tables |
| Tables after startup | 10 (was 8) |
| Existing users, household, members, issue, recommendation | Unchanged |
| `issue_updates` foreign key | `ON DELETE CASCADE` (`confdeltype = 'c'`) |
| Delete issue → timeline rows | 2 rows deleted by the database |
| Second startup (idempotency) | Pass — no errors, no data change |
| Enum filters (`BPL`, all issue statuses) | Pass |
| `scripts/verify_staging_db.py` on the migrated DB | 12 passed, 0 failed |
| Same script on an empty database | 11 passed, 0 failed (after the count fix) |

### C2. API smoke test on PostgreSQL

`scripts/staging_smoke_test.py` against a local uvicorn on the PostgreSQL staging database:
**27 passed, 0 failed.**

Covered: health, resident registration, resident login, profile role, ward list, household
creation, household ownership, family member, grievance submission, resident timeline,
sarpanch login, assignment, resolution with note, timeline order and notes, six-agent analysis
(6 of 6 agents), recommendation generation and list, scheme list, Gram Sabha create/list/update,
report data, resident blocked from `/sarpanch/households` (403), resident blocked from
`/sarpanch/gram-sabha` (403), anonymous request (401).

### C3. Demo reset

| Check | Result |
| --- | --- |
| Reset on staging (`ENVIRONMENT=development`) | Pass — reseeded 29 households, 10 issues, 10 recommendations |
| Reset with `ENVIRONMENT=production` | Refused, as designed |
| Operational counts after the non-destructive run | Unchanged |

### C4. Browser and CSP (production build, local static server)

The build was served with the exact `render.yaml` security headers. The preview proxy replaces
the `Content-Security-Policy` header, so the browser test injected the **exact production CSP
string** on the document response. The browser then enforced it.

| Check | Result |
| --- | --- |
| Sign-in form → `/admin` | Pass |
| Dashboard | 8 charts (line, donut, bar), live counts from PostgreSQL |
| Pages opened | households, grievances, decision support, Gram Sabha, reports, wards, administration — all rendered, no error state |
| Google Fonts (Inter, Noto Sans Devanagari) | Loaded, no CSP violation |
| API calls | Pass (same origin) |
| External fetch (`https://httpbin.org/get`) | Blocked: "violates … connect-src 'self' https://*.onrender.com" |
| Desktop 1440×900 | No horizontal overflow |
| Mobile 390×844 | No horizontal overflow, cards stack, menu collapses |

One CSP violation appeared in the console: `static.cloudflareinsights.com/beacon.min.js`
blocked by `script-src 'self'`. That script is injected by the preview proxy, not by the app.
It will not be present on Render.

Screenshots: `screenshots/staging-admin-dashboard-desktop.png`,
`screenshots/staging-admin-dashboard-mobile.png`.

### C5. Not verified

- The real Render staging deploy, the real Supabase project, and the real cross-origin request
  from the deployed static site to the deployed backend.
- The CSP header as Render delivers it (the preview proxy replaced it locally).
- CSV download and the browser print-to-PDF dialog (the data endpoints were verified; the
  browser actions were not).
- The Streamlit portals against the staging backend.
- Whether the existing Render backend is Blueprint-managed (needs dashboard access).
- The service name, region and plan behind `panchayat-backend-adyy.onrender.com`.

---

## D. After staging is provisioned

```bash
# 0. Target inspection: prints host and project reference, connects to nothing
DATABASE_URL="<staging uri>" ENVIRONMENT=staging \
EXPECTED_DATABASE_HOST="<staging host>" \
  python scripts/verify_staging_db.py --check-target

# 1. Database and migration
DATABASE_URL="<staging uri>" ENVIRONMENT=staging SECRET_KEY="<secret>" \
EXPECTED_DATABASE_HOST="<staging host>" \
  python scripts/verify_staging_db.py --confirm-staging

# 2. End-to-end API flow (creates synthetic records; staging only)
python scripts/staging_smoke_test.py \
  --base-url https://panchayat-backend-staging.onrender.com/api/v1 \
  --confirm-staging \
  --sarpanch-user sarpanch --sarpanch-password "$STAGING_SARPANCH_PASSWORD"

# 3. Browser
#    Open https://smart-panchayat-web-staging.onrender.com
#    Sign in, open every admin page, check the console for CSP violations,
#    check 390 px width, export a CSV, print one report to PDF.
```

---

## E. Staging environment variables (placeholders only)

Backend service `panchayat-backend-staging`:

| Name | Placeholder | Notes |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres.<staging-ref>:<staging-password>@aws-0-<region>.pooler.supabase.com:5432/postgres` | Staging project only. URL-encode the password. |
| `EXPECTED_DATABASE_HOST` | `aws-0-<region>.pooler.supabase.com` | Required. Startup fails when the host of `DATABASE_URL` differs. |
| `EXPECTED_SUPABASE_PROJECT_REF` | `<staging-ref>` | Required for Supabase in practice: pooler hosts are shared by many projects. |
| `FORBIDDEN_SUPABASE_PROJECT_REFS` | `<production-ref>` | Optional but recommended. Always refused, in every environment. |
| `FORBIDDEN_DATABASE_HOSTS` | empty | Optional. Comma-separated hosts or dot-prefixed suffixes. |
| `SECRET_KEY` | Render `generateValue` (32+ chars) | Startup fails in production below 32 chars. |
| `SEED_API_KEY` | Render `generateValue` | Protects `/seed-database` and `/seed-demo-data`. |
| `DEFAULT_SARPANCH_PASSWORD` | `<strong-password>` | Creates `sarpanch` on first start. Set by hand. |
| `DEFAULT_ADMIN_PASSWORD` | `<strong-password>` | Optional. |
| `DEFAULT_RESIDENT_PASSWORD` | `<strong-password>` | Optional demo resident. |
| `ENVIRONMENT` | `production` | Runs the production guards. Disables `/seed-demo-data`. |
| `DEBUG` | `False` | |
| `ALLOWED_ORIGINS` | `https://smart-panchayat-web-staging.onrender.com` | One exact origin. No wildcard, no path, no trailing slash needed. |
| `VILLAGE_NAME` | `Alandi Gram Panchayat` | Display only. |
| `DISTRICT` | `Pune` | Display only. |
| `STATE` | `Maharashtra` | Display only. |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | leave empty | Optional. The six agents work without them. |

Static site `smart-panchayat-web-staging`:

| Name | Placeholder | Notes |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `https://panchayat-backend-staging.onrender.com/api/v1` | Build time only. A change needs a new deploy. |

Secrets: enter them in the Render dashboard only. Never in a file, a commit, a log or a chat.

### How staging is kept away from production

| Control | How |
| --- | --- |
| Different database | New Supabase project. Separate `DATABASE_URL` on the staging service only. |
| Different host | Staging has its own Render service and URL. Production keeps `-adyy`. |
| Different branch | Staging tracks `freebuff/7ba6ea8cc07da6c9c7007833`. Production keeps `main`. |
| Separate CORS | Staging `ALLOWED_ORIGINS` has one staging origin. Production has its own value. |
| Production guards on | `ENVIRONMENT=production` rejects `*` origins, weak secrets and demo seeding. |
| Script guards | `verify_staging_db.py` needs `--confirm-staging` and refuses demo reset in production. |

Staging is now guarded by code (`backend/app/core/db_guard.py`). Startup fails when the host is
not `EXPECTED_DATABASE_HOST`, when the Supabase project reference is forbidden or not the expected
one, when `DATABASE_URL` is missing, or when it is SQLite in staging or production. The smoke test
refuses the production backend URL and needs `--confirm-staging`. The staging build refuses the
production API URL.

---

## F. Rollback

| Level | Action | Effect |
| --- | --- | --- |
| Frontend only | Suspend or delete `smart-panchayat-web-staging` | React staging goes away. Backend and data stay. |
| Frontend build | Redeploy the static site with the old `VITE_API_BASE_URL` | Old bundle comes back. |
| Backend | Suspend `panchayat-backend-staging`, or roll back to the previous deploy | API stops or returns to the last good build. |
| Backend config | Restore the previous `ALLOWED_ORIGINS` value and redeploy | CORS returns to the old list. |
| Database | Delete the Supabase staging project | All staging data goes. Nothing else is touched. |
| Whole staging | Delete both Render services and the Supabase project | Staging is gone. Production was never part of it. |

Never roll back by pointing staging at the production database or the production service.

---

## G. File changes and status

0. **Resolved — `web/src/lib/` is trackable.** `.gitignore` uses `/lib/`, which matches only the
   repository-root `lib/` directory. All 8 files in `web/src/lib/` (`api.ts`, `auth.tsx`, `hooks.ts`,
   `i18n.tsx`, `theme.tsx`, `types.ts`, `utils.ts`, `format.ts`) show as untracked and are added by
   `git add web`. No change is needed.
1. `render.staging.yaml` — **created.** It holds only the two `-staging` services, the explicit
   feature branch and the three database guard variables. A blueprint sync cannot touch
   `panchayat-backend`.
2. `scripts/verify_staging_db.py` — **not changed.** It uses `db_guard.py` before it imports the app.
   It refuses a forbidden project reference only when `FORBIDDEN_SUPABASE_PROJECT_REFS` is set. Set
   that variable before you run it.
3. `web/vite.config.ts` — **applied.** The build fails when `VITE_API_BASE_URL` points at
   `panchayat-backend-adyy.onrender.com`.
4. `DEPLOYMENT.md` — **applied.** It has the confirmed production URL and the staging pointer.
5. `render.yaml` — **unchanged.** Production config stays as it is.
6. `backend/app/core/config.py` — **applied.** `EXPECTED_DATABASE_HOST`,
   `EXPECTED_SUPABASE_PROJECT_REF` and `FORBIDDEN_SUPABASE_PROJECT_REFS` are read and enforced by
   `db_guard.py` at startup.

### Branch state (14 Dec 2026)

| Check | Result |
| --- | --- |
| Remote branches (`git ls-remote --heads origin`) | Only `refs/heads/main` = `2193290` |
| Local branch `freebuff/7ba6ea8cc07da6c9c7007833` | Exists, also at `2193290`, no upstream |
| Commits ahead of remote `main` | 0 |
| Changed or untracked working files | 21 modified, 71 untracked files (plus `HANDOFF.md` and `handoff/`, excluded locally) |

The branch is local only, and it holds no commits. Every React, backend, hardening and staging
change is uncommitted in the working tree. Render cannot deploy it until you commit and push.
