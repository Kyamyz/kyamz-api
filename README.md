# KYAMZ API

Developer-first public REST API platform. Full-stack TypeScript architecture:

- **Web:** Next.js 15 App Router, React 19, TypeScript and custom Neo-Brutalist CSS.
- **API:** Fastify 5 + TypeScript.
- **Database:** PostgreSQL 16 + Prisma.
- **Security:** Argon2 password hashing, hashed API keys, JWT sessions and rate limiting.

## Features
- Email/password registration and login.
- Automatic `kyamz_` API keys (hash-only storage; shown once at creation/rotation).
- FREE / PREMIUM / ENTERPRISE / single OWNER roles.
- Daily quota enforcement, plan-gated endpoints and request logs.
- Owner user and endpoint management APIs.
- Config-driven JSON, text, link and image response endpoints.
- Consistent JSON identity: `"api": "Kyamz-Api"`.
- Responsive Next.js landing page, quick-start docs and plan overview.

**Uploaded executable modules are not run inside the API process.** A real upload/deploy feature must use a separate sandboxed worker with strict resource and network controls. Current endpoints are configuration-based.

## Deploy
Requires Docker Engine and Compose. Clone the repository:

```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, JWT_SECRET, OWNER_EMAIL and OWNER_PASSWORD.
# NEXT_PUBLIC_SITE_URL should be your public HTTPS origin.
docker compose up -d --build
docker compose ps
docker compose logs -f web app
```

Next.js listens on host `127.0.0.1:3001`; Fastify is private on the Docker network at `app:3000`. Configure Nginx/Caddy with HTTPS to proxy the website to `127.0.0.1:3001`. Next.js internally forwards API routes to Fastify. PostgreSQL is never exposed publicly.

## API use

```bash
curl https://YOUR_DOMAIN/api/v1/example -H 'x-api-key: kyamz_YOUR_KEY'
```

Every API response includes `api: "Kyamz-Api"`. Default daily quotas: FREE 100, PREMIUM 5,000, ENTERPRISE 50,000, OWNER unlimited. Configure production secrets before launch. Use Asia/Jakarta timezone for WIB quota reset.

## Development

Backend (from repository root):
```bash
npm install
npm run dev
```

Frontend:
```bash
cd web
npm install
npm run dev
```
Set `BACKEND_URL=http://127.0.0.1:3000` for local frontend development.

Before public launch: configure HTTPS, strong secrets, backups, email verification, password reset, monitoring, abuse controls and test database restores. Current quota counting uses PostgreSQL.
