# FlowInsight

Multi-tenant productivity app: **React (Vite) + Express on Vercel serverless (Option B) + Firebase Firestore + OpenAI**.

## Architecture

| Layer | Role |
|--------|------|
| **Vercel** | Hosts static frontend (`dist/`) and the **single** serverless function `api/index.js` that runs Express. |
| **Firestore** | Source of truth: orgs, users, tasks, goals, files, chat messages, integrations, and **context chunks** for chat retrieval. |
| **OpenAI** | Chat replies grounded on Firestore data + retrieved context chunks. |

Data path: **Browser → `https://<vercel>/api/*` → Express → Firestore Admin SDK → Firestore.**

## Features

- Org signup / login (JWT, bcrypt passwords in Firestore)
- Dashboard, goals, tasks, files, AI chat, ClickUp connect + sync
- Active users (last-seen heartbeat → `User.lastSeenAt` in Firestore)
- Context chunks stored under `organizations/{orgId}/contextChunks` for chat grounding (keyword scoring; no local LanceDB on Vercel)

## Firestore layout

- `orgSlugs/{slug}` → `{ orgId }`
- `organizations/{orgId}` → `{ name, slug, createdAt, updatedAt }`
- `organizations/{orgId}/users/{userId}`
- `organizations/{orgId}/tasks/{taskId}`
- `organizations/{orgId}/goals/{goalId}`
- `organizations/{orgId}/files/{fileId}`
- `organizations/{orgId}/messages/{messageId}` (chat)
- `organizations/{orgId}/integrations/{provider}` (e.g. `CLICKUP`)
- `organizations/{orgId}/contextChunks/{chunkId}` (retrieval text for chat)

## Local development

1. **Firebase**: create a project, enable **Firestore**, create a **service account**, download JSON or copy `project_id`, `client_email`, `private_key`.

2. **Env**: copy `backend/.env.example` → `backend/.env` and fill `FIREBASE_*`, `JWT_SECRET`, `OPENAI_API_KEY`.

3. **Install & run** (frontend proxies `/api` → `http://localhost:8080`):

```bash
npm run setup
npm run dev:all
```

- App: `http://localhost:3000`
- API (direct): `http://localhost:8080`

## Deploy on Vercel (Option B)

1. Push the repo to GitHub and import the project in [Vercel](https://vercel.com).
2. **Environment variables** (Production + Preview): same as `backend/.env.example` — `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` (paste key with `\n` for newlines), `JWT_SECRET`, `OPENAI_API_KEY`, `FRONTEND_ORIGIN` (your Vercel URL).
3. Build uses `vercel.json`: `npm run build` → `dist/`, API via `api/index.js`.
4. After deploy, open your site; the UI uses **`/api`** by default (same origin). Optional: set `VITE_API_URL` only if the API is on another domain.

## Tab overview (pipelines)

- **Dashboard** — `GET /api/dashboard`, `GET /api/metrics` → Firestore reads → KPIs + ranked tasks.
- **AI Chat** — `POST /api/chat` → loads tasks/goals/files + searches **contextChunks** → OpenAI → writes messages + new chunks.
- **Top Tasks** — dashboard tasks; client ranks by goal link, priority, deadline.
- **Goals** — `POST /api/goals` → Firestore `goals` + context chunk.
- **Files** — `POST /api/files` (metadata) → Firestore `files` + context chunk.
- **Integrations** — ClickUp token in Firestore `integrations`; sync upserts `tasks` + chunks.
- **Active Users** — `POST /api/presence/ping` → `lastSeenAt`; `GET /api/users/active`.
- **Settings** — session + org info from auth and loaded data.

## API (all under `/api`)

`GET /api/health`, `GET /api/health/db`, auth, dashboard, tasks, goals, files, chat, metrics, integrations, presence, `GET /api/lancedb` (returns **Firestore context chunks** for debugging; name kept for compatibility).

## Security notes

- Never commit service account JSON or `OPENAI_API_KEY`.
- Prefer **Firestore security rules** that deny client direct access if you only use the **Admin SDK** on the server.
- Rotate any key that was ever pushed to GitHub.

## Legacy

The `backend/prisma/` folder is **not used** by the running API (Firestore replaced PostgreSQL). You can delete it once you no longer need it for reference.
