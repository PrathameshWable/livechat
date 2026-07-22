# LiveChat

A self-hostable, Discord/Slack-style real-time chat platform — workspaces, channels, threads, voice & video, search, notifications, and moderation. Built as a TypeScript monorepo with a NestJS API and a Next.js web client.

> **Status:** Core platform complete and verified end-to-end — auth, messaging, DMs, rich media, voice/video, search, notifications, and moderation. See the [roadmap](./milestones.md) for planned extensions.

---

## Features

| Area | What's included |
|------|-----------------|
| **Auth** | Email/password with verification, JWT access + refresh rotation, Google & GitHub OAuth (optional), password reset, session management, profile CRUD |
| **Messaging** | Workspaces, channels & categories, invite links, real-time messaging (Socket.io), typing indicators, presence, unread & mention tracking, cursor pagination, edit history & soft delete, `@user`/`#channel`/`@here`/`@everyone` mentions |
| **Direct messages** | 1-on-1 & group DMs (up to 10), DM requests for strangers, block/unblock, read receipts |
| **Rich media** | TipTap rich-text editor (markdown shortcuts, code blocks with syntax highlighting), drag-drop/paste file uploads (S3-compatible, presigned), image lightbox, video/audio players, emoji reactions, threads, pins, Open-Graph link previews, YouTube embeds, message forwarding, jump-to-message |
| **Voice & video** | mediasoup SFU voice channels, video, screen sharing, push-to-talk, mute/deafen, device pickers, live speaking indicators, per-channel user limits |
| **Search** | Meilisearch full-text search with channel/author/date/has-file filters, highlighting, saved searches, ⌘K quick search |
| **Notifications** | In-app notification center, per-scope preferences, Do Not Disturb schedule, Web Push (VAPID + service worker) |
| **Moderation** | Custom roles with a permission bitmask, word/phrase filters, anti-spam flood & duplicate detection, timeout/ban/kick, report queue, workspace audit log, optional pluggable toxicity classifier |

---

## Tech stack

- **Monorepo:** Turborepo + npm workspaces
- **API:** NestJS 10, Prisma 5, PostgreSQL 16, Socket.io, Redis 7, mediasoup, Meilisearch, BullMQ
- **Web:** Next.js 14 (App Router), React 18, Zustand, React Query, Tailwind CSS, TipTap, mediasoup-client
- **Shared:** a `@livechat/shared` package of TypeScript types & WebSocket event contracts
- **Infra (dev):** Docker Compose — Postgres, Redis, MinIO (S3), Meilisearch, MailHog, Adminer

```
apps/
  api/        NestJS backend (REST + Socket.io gateways + mediasoup SFU)
  web/        Next.js frontend
packages/
  shared/     Shared types and WS event constants
scripts/      Setup + end-to-end smoke tests
```

---

## Quick start

**Prerequisites:** Node 20+, npm 10+, and Docker Desktop.

```bash
# 1. Install dependencies
npm install

# 2. One-command setup: starts Docker, creates the storage bucket,
#    runs migrations, and seeds a demo workspace + test users
npm run setup

# 3. Start everything (API + web)
npm run dev
```

Then open:

| URL | What |
|-----|------|
| http://localhost:3000 | **Web app** |
| http://localhost:3001/api/docs | API docs (Swagger) |
| http://localhost:8025 | MailHog — catches all outgoing email |
| http://localhost:8080 | Adminer — database browser |
| http://localhost:9001 | MinIO console (object storage) |
| http://localhost:7700 | Meilisearch |

**Sign in with the seeded test users:**

| Email | Password |
|-------|----------|
| `alice@test.dev` | `Password123!` |
| `bob@test.dev` | `Password123!` |

They already share a **Demo Workspace** with `#general`, `#random`, and a `lounge` voice channel. Open the app in two browsers (one per user) to see real-time messaging, presence, voice, and notifications live.

---

## Manual setup

If you'd rather not use `npm run setup`:

```bash
cp .env.example apps/api/.env          # then fill in VAPID keys (see below)
docker compose up -d                   # start infra

# create the uploads bucket (public-read for dev)
docker exec livechat_minio mc alias set local http://localhost:9000 livechat minio_secret
docker exec livechat_minio mc mb --ignore-existing local/livechat-uploads
docker exec livechat_minio mc anonymous set download local/livechat-uploads

npm run db:migrate                     # apply Prisma migrations
npm run db:seed                        # seed test users + demo workspace
npm run dev
```

**Web Push (VAPID) keys** are required for browser push notifications. Generate a pair and paste into `apps/api/.env`:

```bash
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

---

## Optional integrations

Everything below is **optional** — the app runs fully without any of it.

- **Google / GitHub OAuth** — set `GOOGLE_CLIENT_ID`/`SECRET` and/or `GITHUB_CLIENT_ID`/`SECRET` in `apps/api/.env`. The login buttons activate automatically. Redirect URIs are `http://localhost:3001/api/v1/auth/{google,github}/callback`.
- **Toxicity classifier** — set `MODERATION_API_URL` to an HTTP endpoint that accepts `POST { text }` and returns `{ verdict: "SAFE" | "FLAG" | "BLOCK" }`. Without it, moderation still runs word filters and anti-spam; the classifier simply no-ops.
- **LAN / remote voice** — set `MEDIASOUP_ANNOUNCED_IP` to this machine's reachable IP so remote peers can receive media (localhost works out of the box).

---

## Scripts

| Command | Description |
|---------|-------------|
| `npm run setup` | First-run bootstrap (Docker + bucket + migrate + seed) |
| `npm run dev` | Run API and web in watch mode |
| `npm run build` | Production build of all workspaces |
| `npm run type-check` | Type-check every workspace |
| `npm run lint` | Lint every workspace |
| `npm run docker:up` / `docker:down` | Start / stop infra containers |
| `npm run db:migrate` | Apply Prisma migrations |
| `npm run db:seed` | Seed test users + demo workspace |
| `npm run db:studio` | Open Prisma Studio |
| `npm run smoke` | Run all end-to-end smoke tests (requires infra + API running) |

---

## Testing

Each phase ships an end-to-end smoke test in `scripts/` that drives the live API:

```bash
npm run dev            # in one terminal (API must be reachable on :3001)
npm run smoke          # in another — runs all four suites
```

- `ws-smoke-test.js` — real-time messaging & typing over WebSocket (Phase 2)
- `phase3-smoke-test.js` — uploads, reactions, threads, pins, previews, forwarding (24 checks)
- `phase4-smoke-test.js` — voice signaling: mediasoup transports, peer events, rosters (14 checks)
- `phase5-smoke-test.js` — search, notifications, moderation (26 checks)

---

## Production notes

- Replace all JWT secrets and the Meilisearch master key.
- Point `S3_*` at real AWS S3 / Cloudflare R2 instead of MinIO.
- Set `MEDIASOUP_ANNOUNCED_IP` to the server's public IP and open the RTC UDP/TCP port range (40000–40100).
- Use a real SMTP provider for `MAIL_*`.
- Run behind TLS; set `WEB_URL` / cookie domains accordingly.
- The API is horizontally scalable except for the single-instance mediasoup worker and in-memory voice room state — pin voice channels to one instance or add a Redis-backed router registry to scale voice.

---

## License

MIT
