# Judge Researcher (React + CourtListener API)

Web app for researching judges using CourtListener's v4 APIs:

- `/people/`
- `/positions/`
- `/political-affiliations/`
- `/educations/`
- `/aba-ratings/`
- `/retention-events/`
- `/sources/`

The frontend is React (Vite). The backend is Express and keeps your CourtListener token server-side.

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
- `GET /api/people/:personId/profile?includeSources=true|false`
- `GET /api/research?name=...&maxPeople=...&includeAliases=true|false&includeSources=true|false&filter=key=value`
- `GET /api/endpoints/:endpoint/options`

`filter` is repeatable. Example:

`/api/people/search?name=John&filter=educations__school__name__contains=Rochester&filter=gender=F`

## Notes

- By default alias records are excluded with `is_alias_of__isnull=true`.
- The UI allows loading endpoint OPTIONS metadata for field/filter discovery.
- If `COURTLISTENER_API_TOKEN` is blank, requests are still attempted without auth.

