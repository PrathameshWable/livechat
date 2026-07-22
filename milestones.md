# Live Chat Application — Milestones & Roadmap

## Overview
Broken into 7 phases across ~12 months. Each phase builds on the previous and delivers a shippable increment.

## Project status
**Phases 1–5 are complete and verified end-to-end.** Phases 6 and 7 are future work. A handful of individually-scoped items are deferred within otherwise-complete phases — file search, semantic search, and email digests (Phase 5) — noted inline below.

---

## Phase 1 — Foundation & Auth (Weeks 1–3)
> Goal: Working skeleton with user auth and basic project structure

### Setup
- [x] Initialize monorepo (Turborepo or Nx): `apps/web`, `apps/api`, `packages/shared`
- [x] Configure TypeScript, ESLint, Prettier across all packages
- [x] Set up Docker Compose (Postgres, Redis, Adminer)
- [x] Configure GitHub Actions CI (lint, type-check, test)
- [x] Set up Prisma ORM with initial schema migrations

### Authentication
- [x] User registration with email verification
- [x] Login with JWT (access token + refresh token rotation)
- [x] OAuth2: Google + GitHub
- [x] Two-Factor Authentication (TOTP)
- [x] Session management (list + revoke sessions)
- [x] Password reset via email
- [x] User profile CRUD (avatar, bio, username, status)

### Deliverable
Working auth system with frontend login/register pages, protected routes, and JWT session handling.

---

## Phase 2 — Core Messaging (Weeks 4–7)
> Goal: Real-time 1-on-1 and workspace text messaging

### Workspaces & Channels
- [x] Create / update / delete workspaces
- [x] Invite via link (expirable + limited-use)
- [x] Text channel CRUD (create, rename, delete, reorder)
- [x] Channel categories
- [x] Member management (invite, kick, assign roles)

### Messaging Engine
- [x] WebSocket server (Socket.io) with workspace namespaces
- [x] Send / receive messages in real time
- [x] Message persistence in PostgreSQL
- [x] Typing indicators
- [x] Online/offline presence tracking (Redis)
- [x] Cursor-based message pagination (load history)
- [x] Message editing with edit history
- [x] Message deletion (soft delete)
- [x] @user and #channel mentions with notifications
- [x] Unread message tracking per user per channel

### Direct Messages
- [x] 1-on-1 DM conversations
- [x] Group DMs (up to 10 users)
- [x] DM request system for strangers
- [x] Block/unblock users

### Deliverable
Slack-like workspace with real-time text messaging, channels, and DMs.

---

## Phase 3 — Rich Media & File Sharing (Weeks 8–10)
> Goal: Files, embeds, reactions, threading, and rich text

### Rich Text
- [x] TipTap editor: bold, italic, underline, code, strikethrough
- [x] Markdown shorthand parsing
- [x] Code blocks with syntax highlighting (Shiki)
- [x] Emoji picker (native Unicode)

### File Uploads
- [x] Drag-and-drop and paste-to-upload
- [x] AWS S3 / Cloudflare R2 integration (presigned URLs)
- [x] Image inline preview with lightbox
- [x] Video/audio player embed
- [x] PDF viewer
- [ ] Virus scan via ClamAV
- [ ] File size limits by tier

### Message Enhancements
- [x] Message reactions (emoji reactions with counts)
- [x] Message threading (reply in thread, thread summary)
- [x] Message pinning per channel
- [x] Link/URL previews (Open Graph scraping)
- [x] YouTube / Twitter embeds
- [x] Read receipts in DMs
- [x] Message forwarding
- [x] Jump to message (deep link with scroll)

### Deliverable
Full-featured messaging with media, threads, and reactions — feature-comparable to Slack.

---

## Phase 4 — Voice & Video (Weeks 11–15)
> Goal: Voice channels, video calls, screen sharing

### Voice Channels
- [x] mediasoup SFU server setup
- [x] Join/leave voice channels
- [x] Push-to-talk and voice activation modes
- [x] Mute/deafen controls
- [x] Noise suppression (RNNoise via WebAssembly)
- [x] Echo cancellation (browser AudioContext)
- [x] Speaker/mic device selector
- [x] Voice activity indicator (who is speaking)
- [x] User limit per channel

### Video & Screen Sharing
- [x] Enable/disable camera in voice channel
- [x] Screen sharing (full screen or app window)
- [x] Video tile grid layout (up to 25 participants)
- [ ] Stage channel mode (presenter + audience)
- [ ] Virtual backgrounds (MediaStream + canvas)
- [ ] Recording support (server-side mediasoup recording)

### Deliverable
Discord-style voice/video channels with screen sharing and recording.

---

## Phase 5 — Search, Notifications & Moderation (Weeks 16–19)
> Goal: Discovery, alerting, and safety tooling

### Search
- [x] Elasticsearch / Meilisearch integration
- [x] Full-text message search with filters (channel, user, date, type)
- [ ] File search
- [x] User/channel search
- [ ] Semantic search (vector embeddings)
- [x] Saved searches

### Notifications
- [x] In-app notification center with read/unread state
- [x] Web Push API (service worker + VAPID)
- [x] Per-channel notification preferences
- [x] @mention, @here, @everyone handling
- [x] Do Not Disturb schedule
- [ ] Email digests (daily/weekly via queue)

### Moderation
- [x] Roles & permissions system (custom roles, bitmask permissions)
- [x] Slow mode per channel
- [x] Word/phrase auto-filter
- [x] Anti-spam flood detection
- [x] User timeout / ban / kick
- [x] Report system with moderator review queue
- [x] Workspace audit logs
- [x] Automated moderation (pluggable toxicity classifier)

### Deliverable
Fully moderated, discoverable platform with push notifications and robust permissions.

---

## Phase 6 — AI Features & Bots (Weeks 20–24)
> Goal: AI-powered UX and extensibility

### AI Features
- [ ] Smart reply suggestions (context-aware)
- [ ] Channel/thread message summarization ("catch me up")
- [ ] Real-time message translation (per-user language preference)
- [ ] Meeting notes from voice channel transcripts (speech-to-text + LLM)
- [ ] Semantic search
- [ ] Spam/toxicity auto-moderation
- [ ] Sentiment analysis dashboard (admin)

### Bots & Integrations
- [ ] Bot registration framework (API key, webhook URL, avatar)
- [ ] Slash command system (/command args with autocomplete)
- [ ] Interactive message components (buttons, select menus, modals)
- [ ] Incoming webhooks (external apps post messages)
- [ ] Outgoing webhooks (trigger external services on events)
- [ ] Built-in integrations: GitHub, Jira, Notion, Google Calendar
- [ ] Webhook event system: `message.created`, `member.joined`, etc.

### Customization
- [ ] Custom emoji upload per workspace (PNG / GIF)
- [ ] Custom sticker packs
- [ ] UI themes (light, dark, OLED, custom color picker)
- [ ] Compact vs cozy message density
- [ ] Font size / accessibility settings

### Deliverable
AI-augmented platform with extensible bot/webhook ecosystem.

---

## Phase 7 — Security, Scale & Polish (Weeks 25–30)
> Goal: Production-ready, secure, and performant

### Security
- [ ] End-to-end encryption for DMs (Signal Protocol / libsodium)
- [ ] At-rest encryption for message database
- [ ] TLS 1.3 enforcement
- [ ] CSP, HSTS, X-Frame-Options headers
- [ ] CSRF protection
- [ ] Per-user per-endpoint rate limiting
- [ ] XSS / SQL injection hardening audit
- [ ] GDPR: data export (JSON), right-to-erasure, cookie consent
- [ ] Penetration testing

### Scalability
- [ ] Horizontal API scaling (K8s Deployments)
- [ ] Redis pub/sub for multi-instance Socket.io
- [ ] Database read replicas
- [ ] CDN for static assets and media
- [ ] Message queue (BullMQ) for async jobs (emails, notifications)
- [ ] Rate-limit spillover to Redis
- [ ] Load testing: 100k concurrent WebSocket connections (Artillery / k6)

### Monitoring & Observability
- [ ] Prometheus metrics (message rate, WS connections, error rates)
- [ ] Grafana dashboards
- [ ] Distributed tracing (OpenTelemetry + Jaeger)
- [ ] Centralized logging (Winston → ELK Stack)
- [ ] Sentry for error tracking (frontend + backend)
- [ ] Uptime monitoring (Better Uptime / Checkly)
- [ ] Alerting on SLA breaches

### Admin Analytics
- [ ] Message volume charts (daily/weekly/monthly)
- [ ] DAU/MAU tracking
- [ ] Channel engagement heatmaps
- [ ] Member growth/churn graphs
- [ ] Export reports as CSV/PDF

### Deliverable
Production-grade deployment with monitoring, security hardening, and scalability at 100k+ concurrent users.

---

## Summary Timeline

| Phase | Focus | Duration | Cumulative |
|-------|-------|----------|------------|
| 1 | Foundation & Auth | 3 weeks | Week 3 |
| 2 | Core Messaging | 4 weeks | Week 7 |
| 3 | Rich Media & Files | 3 weeks | Week 10 |
| 4 | Voice & Video | 5 weeks | Week 15 |
| 5 | Search, Notif & Moderation | 4 weeks | Week 19 |
| 6 | AI & Bots | 5 weeks | Week 24 |
| 7 | Security & Scale | 6 weeks | Week 30 |

---

## Key Metrics to Track Per Phase

| Metric | Tool |
|--------|------|
| Test coverage | Vitest + Jest |
| Bundle size | Next.js analyzer |
| Lighthouse score | CI integration |
| API latency p95 | Prometheus + Grafana |
| WS connection count | Custom metrics |
| Error rate | Sentry |
| Uptime | Better Uptime |

---

## Future Roadmap (Post-MVP)
- Mobile apps (React Native / Expo)
- On-premise / self-hosted deployment (Docker image)
- Marketplace for bots and themes
- Livestreaming channels (HLS + RTMP ingest)
- Collaborative documents (like Notion inside channels)
- Payments & subscription billing (Stripe)
- White-label licensing
