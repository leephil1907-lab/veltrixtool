# Veltrix architecture

## Application boundaries

- `apps/web`: public storefront, customer application, and protected admin UI. Routes are separated by layout and authorization boundary.
- `supabase/migrations`: reviewed, versioned PostgreSQL schema and RLS policies.
- `supabase/functions`: trusted server-side workflows such as payment webhook verification and signed delivery.
- `packages/*`: shared types, schemas, and utilities as the platform grows.

## Trust boundaries

1. The browser uses the Supabase publishable/anon key only.
2. Supabase Auth identifies users. Authorization is enforced by PostgreSQL RLS and trusted server-side functions, not by hidden UI controls.
3. Admin role assignment is restricted to trusted service-side operations.
4. Payment status is updated only after server-side verification of provider signatures and transaction references.
5. Wallet movements are append-only ledger entries. A displayed balance is derived from ledger/account state, never trusted from a client-submitted amount.
6. Downloads require a valid entitlement and short-lived signed storage URL.
7. Product files are private by default. Public catalogue imagery may use a separate public bucket.

## Main domains

- Identity and access
- Catalogue and product versions
- Orders and order items
- Payment attempts and provider events
- Wallet accounts and immutable transactions
- Entitlements and secure downloads
- Support tickets and messages
- Notifications and audit trail

## Visual architecture

The public storefront is the expressive layer: a restrained cinematic hero, spatial depth, carefully choreographed motion, and selective 3D. Customer and admin surfaces prioritize information density, clarity, accessibility, and speed. All motion respects `prefers-reduced-motion`.

## Delivery sequence

1. Repository and UI foundation.
2. Supabase project selection, schema application, and auth.
3. Catalogue backed by real database records.
4. Customer account, orders, entitlements, and support.
5. Payment provider integration with verified webhooks.
6. Admin operations, audit trail, security testing, and deployment.
