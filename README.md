# KYAMZ API
Developer-first public REST API platform built with Fastify, TypeScript, PostgreSQL, Prisma and a Neo-Brutalist dashboard.

## Foundation
- Email/password auth with Argon2id.
- Automatic kyamz_ API keys (hash-only storage).
- FREE / PREMIUM / ENTERPRISE / single OWNER roles.
- Daily quota enforcement, plan-gated endpoints and request logs.
- Owner user and endpoint management.
- Config-driven JSON, text, link and image response endpoints.
- Global JSON identity: `"api": "Kyamz-Api"`.
- Landing page, quick-start docs and plan overview.

**Uploaded executable modules are not run inside the API process.** A real upload/deploy feature must run in a separate sandboxed worker with strict resource and network controls. This foundation uses safe configuration-based endpoints instead.

## Deploy
Requires Docker Engine and Compose. Clone this repo, then:
```bash
cp .env.example .env
# Set POSTGRES_PASSWORD, JWT_SECRET, OWNER_EMAIL and OWNER_PASSWORD.
docker compose up -d --build
docker compose logs -f app
```
The app binds to 127.0.0.1:3000. Put Nginx/Caddy with HTTPS in front. PostgreSQL stays on the private Docker network.

## API use
```bash
curl https://YOUR_DOMAIN/api/v1/example -H 'x-api-key: kyamz_YOUR_KEY'
```
Every response includes `api: "Kyamz-Api"`.

Default daily quotas: FREE 100, PREMIUM 5,000, ENTERPRISE 50,000, OWNER unlimited. Adjust in `src/server.ts`. Use Asia/Jakarta timezone for WIB reset.

Before public launch: configure HTTPS, strong secrets, backups, email verification, password reset, monitoring, abuse controls and test database restores. Redis is provisioned for the next iteration; current quota counting uses PostgreSQL.
