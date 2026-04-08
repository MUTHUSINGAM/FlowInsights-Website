# Postman — FlowInsight API (including LanceDB)

Base URL: `http://localhost:8080` (or your deployed API URL).

## 1) Sign up (get JWT)

**POST** `/api/auth/signup`

Headers: `Content-Type: application/json`

Body (raw JSON):

```json
{
  "orgName": "My Company",
  "name": "Your Name",
  "email": "you@example.com",
  "password": "yourpassword123"
}
```

Response: `{ "token": "eyJ...", "user": { ... } }`

Copy `token` for the next steps.

---

## 2) Or sign in

**POST** `/api/auth/login`

```json
{
  "email": "you@example.com",
  "password": "yourpassword123",
  "orgSlug": "my-company"
}
```

`orgSlug` is the slug derived from the organization name (lowercase, hyphens).

---

## 3) LanceDB vectors (org-scoped)

**GET** `/api/lancedb?limit=100`

Headers:

- `Authorization: Bearer <paste token here>`

Optional query:

- `limit` — max rows (default 100, max 500)

Example:

```
GET http://localhost:8080/api/lancedb?limit=50
Authorization: Bearer eyJhbGciOi...
```

Response shape:

```json
{
  "orgId": "uuid",
  "count": 12,
  "limit": 50,
  "lancedbPath": "./lancedb-data",
  "rows": [
    {
      "id": "...",
      "org_id": "...",
      "entity_type": "task",
      "entity_id": "...",
      "chunk_text": "...",
      "embedding": [0.01, ...],
      "created_at": "..."
    }
  ]
}
```

---

## 4) Health checks

- **GET** `/` — API info
- **GET** `/api/health` — `{ "ok": true }`

---

## 5) Common errors

- **401 Unauthorized** — missing or invalid `Authorization: Bearer` token.
- **DATABASE_URL** errors — ensure project **root** `.env` has real Supabase URLs; root overrides `backend/.env`. Restart `npm run dev:all`.
