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

- **Email-based authentication** (JWT, bcrypt passwords in Firestore)
- Dashboard, goals, tasks, files, AI chat
- **Multi-app integrations**: ClickUp, Notion, Slack, Jira, GitHub, Asana, Trello, Linear
- Active users (last-seen heartbeat → `User.lastSeenAt` in Firestore)
- Context chunks stored under `organizations/{orgId}/contextChunks` for chat grounding (keyword scoring; no local LanceDB on Vercel)

## Firestore layout

- `signupRecords/{userId}` → one readable row per signup: `type` (`ORG_SIGNUP`), `orgId`, `userId`, `orgName`, `orgSlug`, `userDisplayName`, `email`, `emailLower`, `role` (`OWNER` | `ADMIN` | `MEMBER`), `createdAt` (no password; hash only under `users`)
- `orgSlugs/{slug}` → `{ orgId, slug, orgName, createdAt }`
- `organizations/{orgId}` → `{ name, slug, ownerUserId, ownerEmail, createdAt, updatedAt }`
- `organizations/{orgId}/users/{userId}` → `{ name, email, emailLower, passwordHash, role, orgSlug, orgName, lastSeenAt, createdAt }`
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
- **Integrations** — Multi-app support (ClickUp, Notion, Slack, Jira, GitHub, Asana, Trello, Linear); tokens encrypted in Firestore `integrations`; sync upserts `tasks` + chunks.
- **Active Users** — `POST /api/presence/ping` → `lastSeenAt`; `GET /api/users/active`.
- **Settings** — session + org info from auth and loaded data.

## API (all under `/api`)

### Authentication
- `POST /api/auth/signup` — Create new organization and owner user (email-based)
- `POST /api/auth/login` — Login with email and password (no orgSlug required)
- `GET /api/me` — Get current user info

### Core Features
- `GET /api/health`, `GET /api/health/db` — Health checks
- `GET /api/dashboard` — Dashboard data (tasks, goals, files)
- `GET /api/metrics` — Organization metrics
- `GET /api/tasks`, `POST /api/tasks` — Task management
- `GET /api/goals`, `POST /api/goals` — Goal management
- `GET /api/files`, `POST /api/files` — File metadata management
- `POST /api/chat` — AI chat with context retrieval
- `GET /api/chat/history` — Chat message history

### Integrations (Multi-app Support)
- `GET /api/integrations` — List all connected integrations
- `GET /api/integrations/:provider` — Check specific integration status
- `POST /api/integrations` — Connect new integration (generic endpoint for all providers)
- `DELETE /api/integrations/:provider` — Disconnect integration
- `POST /api/integrations/clickup/sync` — Sync ClickUp tasks (legacy endpoint)

**Supported Providers**: CLICKUP, NOTION, SLACK, JIRA, GITHUB, ASANA, TRELLO, LINEAR

### Presence & Activity
- `POST /api/presence/ping` — Update user last seen timestamp
- `GET /api/users/active` — List recently active users

### Debugging
- `GET /api/lancedb` — Returns **Firestore context chunks** for debugging (name kept for compatibility)

## Security notes

- Never commit service account JSON or `OPENAI_API_KEY`.
- Prefer **Firestore security rules** that deny client direct access if you only use the **Admin SDK** on the server.
- Rotate any key that was ever pushed to GitHub.

## Legacy

The `backend/prisma/` folder is **not used** by the running API (Firestore replaced PostgreSQL). You can delete it once you no longer need it for reference.
