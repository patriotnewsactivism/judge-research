# Judge Researcher (React + CourtListener API)

Web app for researching judges using CourtListener's v4 APIs:

- `/people/`
- `/positions/`
- `/political-affiliations/`
- `/educations/`
- `/aba-ratings/`
- `/retention-events/`
- `/sources/`

The frontend is React (Vite). Local development uses Express; Vercel production uses serverless functions in `api/`.

## 1) Setup

```bash
npm install
cp .env.example .env
```

Set `COURTLISTENER_API_TOKEN` in `.env`.

## 2) Run in development

```bash
npm run dev
```

- React app: `http://localhost:5173`
- API server: `http://localhost:3001`

## 3) Build frontend

```bash
npm run build
```

## API routes exposed by the backend

- `GET /api/health`
- `GET /api/people/search?name=...&maxPeople=...&includeAliases=true|false&filter=key=value`
- `GET /api/people-search?name=...&maxPeople=...&includeAliases=true|false&filter=key=value`
- `GET /api/people/:personId/profile?includeSources=true|false`
- `GET /api/person-profile?personId=123&includeSources=true|false`
- `GET /api/research?name=...&maxPeople=...&includeAliases=true|false&includeSources=true|false&filter=key=value`
- `GET /api/endpoints/:endpoint/options`
- `GET /api/endpoint-options?endpoint=people`

`filter` is repeatable. Example:

`/api/people/search?name=John&filter=educations__school__name__contains=Rochester&filter=gender=F`

## Notes

- By default alias records are excluded with `is_alias_of=` (null alias target).
- The UI allows loading endpoint OPTIONS metadata for field/filter discovery.
- If `COURTLISTENER_API_TOKEN` is blank, requests are still attempted without auth.
- The People API currently expects `gender` values like `f`, `m`, or `o` (lowercase).
- Name search is mapped to supported CourtListener fields (`name_first__istartswith` / `name_last__istartswith`) instead of deprecated `name__contains`.

## Deploying to Vercel

Set these environment variables in your Vercel project:

- `COURTLISTENER_API_TOKEN` (required for higher API limits/private access)
- `COURTLISTENER_BASE_URL` (optional, defaults to CourtListener v4 URL)
- `HTTP_TIMEOUT_MS` (optional)
- `HTTP_MAX_RETRIES` (optional)

After redeploy, these routes are served directly by Vercel Functions under `/api/*`.

Important: In Vercel project settings, keep **Root Directory** set to the repository root (not `dist`). If Root Directory is `dist`, `/api/*` functions will 404.
