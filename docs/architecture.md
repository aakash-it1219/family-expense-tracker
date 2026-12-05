# Family Expense Tracker — Architecture

| | |
|---|---|
| **Status** | Draft v0.1 |
| **Last updated** | 2026-12-05 |
| **Scope** | Technical architecture, stack, environments, deployment and CI/CD |

---

## 1. Overview

A Progressive Web App (PWA) that family members install on their phones to log daily expenses. All entries go to one central database so the family's spending can be seen and analysed in one place.

### Goals

- Every family member can log an expense from their phone in a few seconds.
- A central view of family spending: by member, category, payment method and month.
- Installable on Android and iOS as a PWA, with no app-store release.
- Lightweight and cheap to run (a single small server).
- The administrator can query the database directly with a desktop DB client.
- Built with Docker and deployed through an end-to-end GitHub Actions CI/CD pipeline.

### Non-goals (for now)

- Native app-store apps.
- Several unrelated households on one deployment (the schema allows it, but it isn't a feature yet).
- Bank or UPI integration and automatic transaction import.

---

## 2. Architecture

```mermaid
flowchart TB
    subgraph Phones["Family members' phones (Android / iOS)"]
        PWA["PWA<br/>React · Vite · TypeScript · Tailwind<br/>vite-plugin-pwa · TanStack Query<br/>(Phase 2) Dexie offline queue"]
    end

    subgraph VPS["VPS — Docker Compose"]
        Caddy["Caddy<br/>Auto HTTPS · security headers<br/>serves PWA static files"]
        API["API<br/>Node.js 24 · Fastify · Zod · Drizzle<br/>session auth · RBAC · rate limiting · audit log"]
        DB[("SQLite<br/>/data/expenses.db (WAL)<br/>Docker volume")]
        LS["Litestream sidecar"]
    end

    Storage[("Object storage<br/>Cloudflare R2 / Backblaze B2")]

    subgraph Laptop["Admin laptop"]
        Client["DBeaver / TablePlus /<br/>DB Browser for SQLite"]
        SSH["SSH + sqlite3"]
    end

    PWA -- "HTTPS (REST/JSON)" --> Caddy
    Caddy -- "/api/*" --> API
    API --> DB
    LS -- "continuous replication" --> Storage
    DB -.-> LS
    Storage -- "litestream restore<br/>(read-only copy)" --> Client
    SSH -- "ad-hoc fixes" --> DB
```

### Layers

| Layer | Responsibility |
|---|---|
| **Client (PWA)** | UI, form validation, caching the app shell, talking to the API. Phase 2 adds a queue for entries made offline. |
| **Edge (Caddy)** | Ends TLS (certificates issued and renewed automatically), serves the static PWA files, sends `/api/*` to the API, adds security headers. |
| **API (Fastify)** | Authentication, authorisation (roles), validation, business rules, reporting queries, audit logging. |
| **Data (SQLite)** | Stores data in a single file on a Docker volume, in WAL mode. |
| **Backup (Litestream)** | Copies the SQLite file to object storage continuously, so it can be restored to any point in time. |

---

## 3. Technology stack

| Layer | Choice | Rationale |
|---|---|---|
| Frontend framework | React + TypeScript + Vite | Widely used and fast to build with. Vite produces small bundles, which matters on phones. |
| Styling / UI | Tailwind CSS (+ shadcn/ui) | Mobile-first styling that adds nothing at runtime. |
| Server state | TanStack Query | Caching, retries, background refetching. |
| Charts | Recharts | Category, member and monthly breakdowns. |
| PWA | vite-plugin-pwa (Workbox) | Generates the manifest and service worker. Handles installability and offline caching of the app shell. |
| Offline queue (Phase 2) | Dexie.js (IndexedDB) | Holds expenses entered while offline and syncs them when the connection returns. |
| Push (optional) | Web Push API | Budget alerts and weekly summaries. Android, and iOS 16.4+ when the app is installed. |
| API runtime | Node.js 24 LTS | Same language as the frontend, so types can be shared. |
| API framework | Fastify | Light and fast, with good TypeScript and schema support. |
| Validation | Zod (in `packages/shared`) | One set of schemas used by both the frontend and the API. |
| ORM / migrations | Drizzle ORM + drizzle-kit | Light and close to SQL, with versioned migrations. Also supports Postgres if we ever move. |
| Database | SQLite via better-sqlite3 | No database server to run, one file to back up. Handles a family-sized workload easily. |
| Backup | Litestream | Continuous replication to object storage, also used to get read-only copies for the DB client. |
| Auth | Email + password (argon2id), httpOnly session cookie | Simple and secure for a small, known group of users. |
| Reverse proxy | Caddy | Automatic HTTPS with very little config. |
| Containers | Docker (multi-stage) + Docker Compose | Same setup locally, on staging and in production. |
| Registry | GitHub Container Registry (GHCR) | Built into GitHub Actions. |
| CI/CD | GitHub Actions | Lint, test, build, deploy. |
| Testing | Vitest, Supertest, Playwright | Unit, API integration and end-to-end tests. |
| Monitoring | UptimeRobot on `/api/health`, Docker logs | Free and enough for this scale. |

### Why SQLite and not Postgres

A family of 2–10 people logging a few entries a day is a very light load for SQLite in WAL mode. SQLite removes a server process, simplifies backups (Litestream) and makes CI faster (tests run against an in-memory database).

**Trade-offs we accept:**

- Only **one API instance** can write to the database (fine at this scale).
- A desktop DB client cannot connect to SQLite over the network (see [§7](#7-database-access-from-a-db-client)).

**When to move to Postgres:** several households, a lot of simultaneous writes, or a need for direct remote DB-client writes. Drizzle keeps the move manageable.

Required SQLite settings at startup:

```sql
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;
```

---

## 4. Users, roles and security

### Roles

| Role | Capabilities |
|---|---|
| **Admin** | Everything a Member can do, plus: invite or deactivate members, manage categories, payment methods and budgets, see all shared expenses, reset passwords, export data. |
| **Member** | Log, edit and delete their own expenses. See the family's shared expenses and the dashboards. |

### Onboarding

1. The admin creates an invite, which generates a one-time link with an expiry.
2. The family member opens the link, sets their name and password, and installs the PWA.

### Expense visibility

Each expense is **shared** (visible to the whole household) or **private** (visible only to the person who logged it). *(Pending decision, see [§13](#13-open-decisions).)*

### Security controls

- HTTPS only (Caddy), with HSTS.
- Passwords hashed with **argon2id**.
- Session cookie set to `httpOnly`, `Secure` and `SameSite=Lax`. Sessions are stored server-side.
- CSRF protection on requests that change data.
- Rate limiting on login and invite endpoints.
- Security headers: CSP, X-Content-Type-Options, Referrer-Policy.
- Every query is scoped by `household_id` and checked against the caller's role.
- Soft deletes plus an **audit log** for every create, update and delete.
- Secrets live only in GitHub Environment secrets and in the server's `.env` file, never in git.
- In production the database file is never exposed on any network port.

---

## 5. Data model (initial)

```mermaid
erDiagram
    households ||--o{ users : has
    households ||--o{ invites : issues
    households ||--o{ categories : defines
    households ||--o{ payment_methods : defines
    households ||--o{ expenses : contains
    households ||--o{ budgets : sets
    users ||--o{ expenses : "paid_by / created_by"
    users ||--o{ sessions : has
    users ||--o{ audit_log : performs
    categories ||--o{ expenses : classifies
    categories ||--o{ budgets : limits
    payment_methods ||--o{ expenses : "paid with"
```

| Table | Key columns |
|---|---|
| `households` | `id`, `name`, `base_currency` |
| `users` | `id`, `household_id`, `name`, `email`, `password_hash`, `role` (`admin`\|`member`), `active` |
| `invites` | `id`, `household_id`, `token_hash`, `role`, `expires_at`, `used_at` |
| `categories` | `id`, `household_id`, `name`, `icon`, `color`, `archived` |
| `payment_methods` | `id`, `household_id`, `name` (Cash, UPI, Card…) |
| `expenses` | `id` (client-generated UUID), `household_id`, `paid_by_user_id`, `created_by_user_id`, `amount_minor`, `currency`, `category_id`, `payment_method_id`, `spent_on`, `note`, `visibility` (`shared`\|`private`), `created_at`, `updated_at`, `deleted_at` |
| `budgets` | `id`, `household_id`, `category_id` (nullable = overall), `period` (`monthly`), `amount_minor` |
| `audit_log` | `id`, `user_id`, `entity`, `entity_id`, `action`, `diff_json`, `at` |
| `sessions` | `id`, `user_id`, `expires_at` |

**Conventions:**

- **Money is stored as an integer** in minor units (paise or cents), never as a floating-point number.
- **Client-generated UUIDs** for expenses, so offline sync (Phase 2) can retry without creating duplicates.
- **`household_id` on every table**, so the schema already supports more households later.
- Timestamps are stored in UTC. `spent_on` is a calendar date in the household's local time.
- Indexes: `expenses(household_id, spent_on)`, `expenses(household_id, paid_by_user_id, spent_on)`, `expenses(household_id, category_id, spent_on)`.

---

## 6. Repository layout

A monorepo using pnpm workspaces.

```
family-expense-tracker/
├── apps/
│   ├── web/                    # React PWA
│   └── api/                    # Fastify API, Drizzle schema & migrations
├── packages/
│   └── shared/                 # Zod schemas, shared types, constants
├── infra/
│   ├── docker-compose.yml      # production / staging
│   ├── docker-compose.dev.yml  # local development
│   ├── Caddyfile
│   └── litestream.yml
├── docs/
│   └── architecture.md         # this document
├── .github/
│   ├── workflows/
│   │   ├── ci.yml
│   │   └── deploy.yml
│   └── dependabot.yml
├── Dockerfile.api
├── Dockerfile.web
├── package.json
└── pnpm-workspace.yaml
```

---

## 7. Database access from a DB client

SQLite is a file, not a network service, so a DB client reaches it in one of these ways:

| Method | How | Writes | Use for |
|---|---|---|---|
| **Litestream restore** (primary) | `litestream restore -o ./expenses.db s3://…` on the laptop, then open the file in DBeaver, TablePlus or DB Browser for SQLite | No (local copy) | Analysis, ad-hoc reporting, checking data |
| **SSH + sqlite3** | `ssh vps` → `docker compose exec api sqlite3 /data/expenses.db` | Yes | Occasional manual fixes |
| **sqlite-web** (optional) | Browser-based SQLite UI started only when needed, reachable only over SSH tunnel or Tailscale | Yes | GUI edits on the server |
| **Local development** | `docker-compose.dev.yml` mounts `./data/expenses.db` on the host | Yes | Development: open the file directly |

> **Do not** mount the production database over SSHFS, SMB or NFS. SQLite's file locking isn't reliable on network filesystems, and the database can be corrupted.

Most day-to-day management (users, categories, budgets) should go through **in-app admin screens**, so direct database access is rarely needed.

---

## 8. Containerisation

### Images

| Image | Build | Runtime |
|---|---|---|
| `api` | Multi-stage: install → build TypeScript → copy only production dependencies | `node:24-alpine`, runs as a non-root user, with a `HEALTHCHECK` on `/api/health` |
| `web` | Multi-stage: build the PWA with Vite → copy `dist/` into a Caddy image | `caddy:2-alpine`, which serves the static files and proxies `/api/*` |

Both images are tagged with the **git commit SHA** and pushed to GHCR.

### Production compose services

| Service | Image | Notes |
|---|---|---|
| `web` | `ghcr.io/<owner>/fet-web:<sha>` | Ports 80 and 443. Caddy keeps its certificates on the `caddy_data` volume. |
| `api` | `ghcr.io/<owner>/fet-api:<sha>` | Internal network only. Mounts the `db_data` volume at `/data`. |
| `litestream` | `litestream/litestream` | Mounts `db_data`. Replicates to R2 or B2. |

Database migrations run as a one-off command (`docker compose run --rm api migrate`) before the new `api` container starts.

---

## 9. Environments

| Env | Where | Database | Deployed by | Purpose |
|---|---|---|---|---|
| **local** | Developer laptop, `docker-compose.dev.yml` | `./data/dev.db` with seed data (sample family and users) | Manually | Development with hot reload |
| **staging** | Same VPS, separate Compose project and subdomain | Separate SQLite file and separate Litestream path | Automatically on merge to `main` | Check changes before the family sees them |
| **prod** | VPS | `db_data` volume, Litestream to R2 or B2 | When a `v*` tag is pushed, after **manual approval** | The family's live app |

Configuration comes from environment variables (`DATABASE_PATH`, `SESSION_SECRET`, `APP_URL`, `LITESTREAM_*`, `VAPID_*`). Each GitHub Environment (`staging`, `production`) holds its own secrets.

---

## 10. Hosting

| Option | Cost | Notes |
|---|---|---|
| **Hetzner Cloud VPS** (recommended) | ~€4/month | Simple, reliable, and enough for production and staging together. |
| Oracle Cloud Always Free | Free | Generous resources, but signing up and getting capacity can be difficult. |

**Also required:**

- **A domain** (~$10/year) or a free subdomain (such as DuckDNS), for HTTPS and an easy-to-share URL.
- **An object storage bucket** (Cloudflare R2 or Backblaze B2, both with free tiers) for Litestream.

**Server baseline:** Ubuntu LTS, Docker Engine + Compose plugin, a dedicated `deploy` user with SSH key login only, password login turned off, firewall (UFW) open only for 22, 80 and 443, unattended security upgrades.

---

## 11. CI/CD pipeline (GitHub Actions)

```mermaid
flowchart LR
    subgraph CI["ci.yml — every PR / push"]
        A[Install<br/>pnpm cache] --> B[Lint +<br/>format check]
        B --> C[Typecheck]
        C --> D[Unit tests<br/>Vitest]
        D --> E[API tests<br/>in-memory SQLite]
        E --> F[Build images]
        F --> G[E2E tests<br/>Playwright<br/>incl. roles]
    end

    subgraph STG["deploy.yml — merge to main"]
        H[Build & push<br/>to GHCR :sha] --> I[SSH deploy<br/>staging]
        I --> J[Migrate] --> K[Health check]
    end

    subgraph PRD["deploy.yml — tag v*"]
        L[Manual<br/>approval] --> M[Snapshot DB]
        M --> N[Pull same :sha<br/>images] --> O[Migrate]
        O --> P[up -d] --> Q{Health<br/>check}
        Q -- fail --> R[Rollback to<br/>previous tag]
        Q -- pass --> S[Done / notify]
    end

    CI --> STG --> PRD
```

### `ci.yml` (pull requests and pushes)

1. Install dependencies with pnpm, cached.
2. ESLint and Prettier check.
3. `tsc --noEmit` across all workspaces.
4. Vitest unit tests (web, api and shared).
5. API integration tests with Supertest against in-memory SQLite.
6. Build both Docker images (not pushed).
7. Playwright end-to-end tests against the Compose stack, including multi-user and permission scenarios.

### `deploy.yml`

- **Staging, on merge to `main`:** build and push images tagged with the commit SHA → SSH to the VPS → `docker compose pull` → run migrations → `up -d` → check `/api/health`.
- **Production, on a `v*` tag:** needs approval through the GitHub Environment `production` → take a database snapshot → deploy the **same SHA images** that passed staging → migrate → health check → **automatic rollback** to the previous tag if the check fails.

### Supporting automation

- Dependabot for npm packages, GitHub Actions and Docker base images.
- Branch protection on `main`: the CI checks must pass before merging.

---

## 12. Operations

| Concern | Approach |
|---|---|
| **Backups** | Litestream continuous replication (point-in-time restore), a snapshot before each production deploy, and CSV export in the app. |
| **Restore drill** | Once a month: restore the latest replica to a laptop and check row counts. |
| **Monitoring** | UptimeRobot pings `/api/health` every 5 minutes and alerts by email or Telegram. |
| **Logs** | Structured JSON logs (pino) read with `docker compose logs`, with log rotation turned on. |
| **Updates** | Dependabot PRs, plus monthly base-image rebuilds. |
| **Secrets rotation** | Rotate `SESSION_SECRET` and storage keys yearly or if compromised (rotating `SESSION_SECRET` logs everyone out). |

---

## 13. Open decisions

| # | Decision | Options | Recommendation |
|---|---|---|---|
| 1 | VPS provider | Hetzner / Oracle free tier | Hetzner |
| 2 | Domain | Own domain / free subdomain | Own domain |
| 3 | Private expenses | Shared + private / all shared | Shared + private |
| 4 | Currency | Single (e.g. INR) / multiple | Single at launch, with the `currency` column ready for more |
| 5 | Family size | Number of members | Affects nothing below ~20 users |

---

## 14. Delivery phases

| Phase | Scope |
|---|---|
| **1 — MVP** | Login and invites, roles, add/edit/delete expenses, categories, payment methods, family dashboard (by member, category and month), CSV export, Docker, CI/CD, staging and prod, Litestream backups. |
| **2** | Offline queue and sync (Dexie), budgets and alerts, Web Push notifications. |
| **3** | Recurring expenses, receipt photos (object storage), split and settle-up between members, multiple currencies. |
