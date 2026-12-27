# Kaizo64

| Part | Where | Tech |
|---|---|---|
| `apps/web` | GitHub Pages | Vite + React + React Router + TanStack Query |
| `apps/api` | Cloudflare Workers (Node/Docker entry kept for Koyeb fallback) | Hono + Drizzle ORM |
| Database | Turso (libSQL / SQLite) | — |
| `packages/shared` | — | API response types used by both sides |

## Local development

```sh
npm install
npm run db:migrate   # creates apps/api/local.db (plain SQLite file)
npm run import:load  # loads the real list from data/import.json (see data/README.md)
npm run dev          # API on :8787 (Node entry), web on :5173
```

No Turso account is needed locally. To point local dev at a real Turso database, copy
`apps/api/.env.example` to `apps/api/.env` and fill in the URL and token. To work on a copy of the live
data instead, run `npm run db:pull` and `npm run images:pull` (see docs/DEPLOYING.md → "Copying the live
data to your machine").
`npm run dev:worker -w apps/api` runs the real Workers runtime (needs `apps/api/.dev.vars` with a Turso URL).

Schema changes: edit `apps/api/src/db/schema.ts`, then `npm run db:generate` and `npm run db:migrate`.

## Identity model

`players` is one row per real person; every record points at a player. Logins (email + password, Discord)
live in `player_identities` and attach to a player, so one person with several logins still has one
player row. Players with no login are managed by moderators. Old names go in `player_aliases`.
Auth itself is not built yet.

## Planned: games

[docs/GAMES.md](docs/GAMES.md) is the plan for the Games tab: a checklist of games, each written up in enough detail to build on its own.

## Deploying

See [docs/DEPLOYING.md](docs/DEPLOYING.md) for the full step-by-step guide. The site lives at
`kaizo64.org` and the API at `api.kaizo64.org`.
