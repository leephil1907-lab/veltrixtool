# VELTRIX architecture

## Runtime
- `apps/web`: React/Vite public storefront and customer/admin UI.
- `apps/api`: Express API, server-side auth, request validation and database access.
- `db/migrations`: versioned PostgreSQL schema applied by the API start command.
- Render Managed PostgreSQL is the source of truth. The database is private; connect over Render's internal network.

## Security boundaries
1. The browser never receives database credentials.
2. Passwords are hashed with Argon2id; session tokens are random opaque values and only SHA-256 hashes are stored.
3. Session cookies are HttpOnly and Secure in production.
4. Registration only creates customer roles. Admin privileges are never accepted from client input.
5. Catalogue queries expose active products only.
6. Financial ledger writes and payment state transitions must be implemented only in trusted server workflows after payment-provider verification.
7. Download authorization must check entitlements before issuing short-lived object-storage URLs.
8. Rate limits protect authentication endpoints; all input is validated server-side.

## Data domains
Identity, sessions, profiles, roles, categories, products, versions, orders, order items, payment attempts, wallet accounts, immutable wallet transactions, entitlements, download events, support, notifications and audit logs.

## Remaining integration gates
Payment provider and webhook verification, transactional email, private object storage, admin bootstrap procedure, full customer/admin route coverage, and automated integration/e2e/security tests.
