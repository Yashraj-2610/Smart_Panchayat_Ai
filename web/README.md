# Smart Panchayat — Web application

React 19 + TypeScript + Vite + Tailwind CSS frontend for the Smart Panchayat platform.
It contains two signed-in experiences that share one design system:

- **Resident portal** (`/app`) — household registration, family members, grievance
  submission and tracking, scheme discovery, notifications, profile.
- **Administration portal** (`/admin`) — executive dashboard, household register,
  grievance lifecycle, AI decision support, scheme matching, ward intelligence,
  development proposals, Gram Sabha workspace, reports and administration.

The app talks to the existing FastAPI backend. All access control is enforced by the
API; the interface only hides what the signed-in role cannot use.

## Local development

```bash
cd web
npm install
npm run dev
```

Vite proxies `/api` to `http://localhost:8000`, so start the backend first:

```bash
# from the repository root, with a local database
export DATABASE_URL="sqlite:///./smart_panchayat.db"
python backend/init_db.py
uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
```

Optional synthetic demo data (never in production):

```bash
python backend/seed_demo_data.py
```

## Environment

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | Full API base URL including `/api/v1`. Leave empty locally to use the Vite proxy. Required for `npm run build`; the build fails if it is missing or not a valid https URL ending in `/api/v1`. |
| `VITE_API_PROXY_TARGET` | Dev proxy target. Defaults to `http://localhost:8000`. |

## Build

```bash
VITE_API_BASE_URL=https://<backend>.onrender.com/api/v1 npm run build   # type check + production build
npm run preview
```

Static hosting needs a single-page rewrite from `/*` to `/index.html`. `render.yaml`
contains the Render static site definition.

## Structure

```
src/
  components/        design-system primitives and layout shell
  lib/               API client, auth, i18n, theme, formatting, query hooks
  pages/             landing, auth, resident and admin screens
```

## Interface languages

Navigation, page headings and common actions are translated into English, हिंदी and
मराठी. Record content (household and grievance text entered by users, scheme
descriptions from the database) stays in the language in which it was recorded.

## Known limits

- Ward boundaries are not geocoded, so the ward view is a schematic density map, not a
  geographic map.
- Notifications are derived from real grievance events. Email and SMS delivery are not
  implemented.
- The AI module is rule-based. Priority scores and scheme matches are advisory; the
  interface labels them as such, and no cost or fund release is implied.
- No payment, fund transfer or Aadhaar integration exists.
