# VELTRIX

A cinematic digital marketplace with a customer portal and protected administration layer.

## Stack
- React + TypeScript + Vite storefront
- Express API with server-side validation and session authentication
- Render Managed PostgreSQL (primary database)
- Argon2id password hashing; opaque, hashed session tokens in HttpOnly cookies
- Versioned SQL migrations in `db/migrations`

## Local setup
1. Install Node.js 20+ and pnpm 10.
2. Run `pnpm install`.
3. Copy `.env.example` to `.env` and set `DATABASE_URL`.
4. Run `pnpm migrate`.
5. Run `pnpm dev` from `apps/web` and `pnpm --filter @veltrix/api dev` in a second terminal.

## Render deployment
Deploy the repository as a Node web service in Frankfurt.
- Build: `corepack enable && pnpm install --no-frozen-lockfile && pnpm build`
- Start: `pnpm start`
- Health check: `/api/health`
- Set `DATABASE_URL` to the Render Postgres **internal** connection string in the service's secret environment variables.
- Set `NODE_ENV=production`.
- Keep database credentials server-side; never prefix them with `VITE_`.

The start command applies pending versioned migrations before starting the API. Migrations are transactional and tracked in `schema_migrations`.

## Security notes
- Public registration creates customer accounts only. Admin role assignment must be done through a controlled database/admin bootstrap process.
- Financial records must only be written by trusted server-side payment workflows after provider verification.
- Product files must live in private object storage; do not store downloadable assets on the ephemeral web-service filesystem.
- Payment provider, email, object storage and admin tooling remain integration milestones; no fake checkout or seeded demo products are enabled.
