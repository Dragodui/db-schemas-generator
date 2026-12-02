# DB Schema Generator

Describe a database schema as JSON, see it as an interactive diagram, and export it as
PostgreSQL, MySQL or MongoDB (validator) scripts. Signed-in users can save schemas,
share them publicly, and export saved schemas from the dashboard.

- `client/` — Next.js 15 + React Flow UI
- `server/` — Go (chi + GORM) API backed by PostgreSQL

## Quick start (Docker)

```bash
docker compose up -d --build
```

- UI: http://localhost:3000
- API: http://localhost:8000/api (health check: http://localhost:8000/health)

Set `JWT_SECRET` (at least 16 characters) before running anywhere but your own machine:

```bash
JWT_SECRET=$(openssl rand -hex 32) docker compose up -d --build
```

Other variables: `DB_PORT`, `SERVER_PORT`, `CLIENT_PORT` (host ports), `CLIENT_URL`
(allowed CORS origins, comma-separated) and `NEXT_PUBLIC_API_URL` (API URL baked into the
client at build time).

## Local development

```bash
# database
docker compose up -d db

# server
cd server
cp .env.example .env   # then set JWT_SECRET
go run ./cmd/main.go
go test ./...

# client
cd client
pnpm install
pnpm dev
```

## Schema format

```json
{
  "tables": [
    {
      "name": "users",
      "columns": [
        { "name": "id", "type": "INTEGER", "primaryKey": true, "autoIncrement": true },
        { "name": "email", "type": "VARCHAR", "length": 100, "notNull": true, "unique": true },
        { "name": "role", "type": "ENUM", "enumValues": ["admin", "user"], "default": "user" },
        { "name": "balance", "type": "DECIMAL(10,2)", "default": 0 },
        { "name": "created_at", "type": "TIMESTAMP", "default": "CURRENT_TIMESTAMP" }
      ]
    },
    {
      "name": "posts",
      "columns": [
        { "name": "id", "type": "SERIAL", "primaryKey": true },
        { "name": "user_id", "type": "INTEGER", "notNull": true }
      ],
      "foreignKeys": [
        { "column": "user_id", "references": { "table": "users", "column": "id" }, "onDelete": "CASCADE" }
      ]
    }
  ]
}
```

Column fields: `name`, `type` (MySQL or PostgreSQL type name, optionally with parameters
like `VARCHAR(50)`), `length`, `precision`, `scale`, `primaryKey`, `notNull`, `unique`,
`default` (string, number or boolean; `CURRENT_TIMESTAMP` and function calls such as
`gen_random_uuid()` are kept as expressions), `autoIncrement`, `enumValues` (for `ENUM`/`SET`).

Foreign-key actions: `CASCADE`, `SET NULL`, `SET DEFAULT`, `RESTRICT`, `NO ACTION`.
Types are translated between dialects (e.g. `SERIAL` → `INT AUTO_INCREMENT` in MySQL,
`DATETIME` → `TIMESTAMP` in PostgreSQL). Foreign keys are emitted as `ALTER TABLE`
statements after all tables, so table order does not matter.

## API

| Method | Path | Auth |
| --- | --- | --- |
| POST | `/api/auth/register`, `/api/auth/login` | — |
| GET | `/api/auth/me` | required |
| GET | `/api/schemas` (mine), POST `/api/schemas` | required |
| PUT / DELETE | `/api/schemas/{id}` | owner |
| GET | `/api/schemas/public` | — |
| GET | `/api/schemas/{id}`, `/api/schemas/{id}/export?format=`, `/api/schemas/{id}/download?format=` | public schema or owner |
| POST | `/api/export` (`{ "data": {...}, "format": "postgres" \| "mysql" \| "mongo" }`) | — |
