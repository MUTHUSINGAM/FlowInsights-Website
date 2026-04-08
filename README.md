# FlowInsight

FlowInsight is a multi-tenant productivity app with:
- React + Vite frontend (`flowinsights.jsx`)
- Express + Prisma backend (`backend/`)
- Supabase PostgreSQL for relational data
- LanceDB for vectorized context retrieval
- OpenAI-powered chat summarization/action suggestions

## Core features

- Organization-scoped auth (signup/login with JWT)
- Dashboard with goal-aware top priorities
- AI chat grounded by local + external context
- Goals, tasks, files, and chat history persistence
- ClickUp integration (sync tasks into your org workspace)
- Active user presence tab (last-seen heartbeat)

## How data is stored (Supabase + LanceDB)

### Supabase (PostgreSQL)
Supabase stores all transactional app data through Prisma:
- `Organization`
- `User` (includes `lastSeenAt` for active presence)
- `Task` (including ClickUp-synced tasks via `clickupTaskId`)
- `Goal`
- `FileRecord`
- `ChatMessage`
- `Integration` (encrypted provider tokens, e.g. ClickUp)

Pipeline: Frontend action -> API route -> Prisma write/read -> Supabase table.

### LanceDB (vector context)
LanceDB stores org-scoped contextual chunks in `knowledge_vectors`:
- `org_id`, `entity_type`, `entity_id`, `chunk_text`, `embedding`, timestamps

Pipeline: API event (`task/goal/file/chat` create/sync) -> `indexEntity()` -> LanceDB row -> retrieval during chat (`searchVectorsByOrg`).

## Run the project

## 1) First-time setup

1. Create env:
   - Copy `backend/.env.example` to `backend/.env`
   - Set `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `OPENAI_API_KEY`
2. Install + generate Prisma client:
```bash
npm run setup
```
3. Push schema to Supabase:
```bash
cd backend
npm run db:push
```

## 2) Run both backend + frontend (recommended)

From project root:
```bash
npm run dev:all
```

- Frontend: `http://localhost:3000`
- Backend API: `http://localhost:8080`

## 3) Run separately (optional)

Frontend:
```bash
npm run dev
```

Backend:
```bash
cd backend
npm run dev
```

## Tab-by-tab (with pipeline)

- **Dashboard**: Shows high-level KPI cards and ranked priority tasks.
  Pipeline: `GET /api/dashboard` + `GET /api/metrics` -> Supabase reads -> frontend cards + top list.

- **AI Chat**: Accepts user query and returns summary + next actions using grounded context.
  Pipeline: `POST /api/chat` -> fetch Supabase tasks/goals/files + retrieve LanceDB context (+ ClickUp-synced tasks already in `Task`) -> OpenAI -> save chat + index to LanceDB.

- **Top Tasks**: Displays prioritized tasks with goal linkage and urgency.
  Pipeline: `GET /api/dashboard` tasks -> client ranking (goal-linked first, then priority, then deadline).

- **Goals**: Create and track goal progress.
  Pipeline: `POST /api/goals` / `GET /api/dashboard` -> Supabase `Goal` table -> goal indexed into LanceDB.

- **Files**: Add file metadata and view org file list.
  Pipeline: `POST /api/files` / `GET /api/dashboard` -> Supabase `FileRecord` -> file metadata indexed into LanceDB.

- **Integrations**: Connect ClickUp and sync tasks.
  Pipeline: `POST /api/integrations/clickup` (token validate + encrypted save) -> `POST /api/integrations/clickup/sync` -> upsert into Supabase `Task` + index to LanceDB.

- **Active Users**: Shows users active in a selected recent time window.
  Pipeline: frontend heartbeat `POST /api/presence/ping` every 30s -> updates `User.lastSeenAt` -> `GET /api/users/active?minutes=...`.

- **Settings**: Displays user/org profile and team summary.
  Pipeline: uses authenticated session + loaded org user snapshot from dashboard context.

## API overview

- Auth: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/me`
- Core: `GET /api/dashboard`, `GET /api/metrics`, `GET /api/lancedb`
- Tasks/Goals/Files: `GET/POST /api/tasks`, `GET/POST /api/goals`, `GET/POST /api/files`
- Chat: `POST /api/chat`, `GET /api/chat/history`
- Integrations: `GET/POST/DELETE /api/integrations/clickup`, `POST /api/integrations/clickup/sync`
- Presence: `POST /api/presence/ping`, `GET /api/users/active`

All protected routes use JWT auth + org scoping (`org_id`), so each organization only accesses its own data.
