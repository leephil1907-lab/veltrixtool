# Veltrix

**A cinematic digital marketplace and software platform.**

Veltrix is being built as a production-oriented marketplace with a public storefront, authenticated customer application, and protected administration console. The visual direction is inspired by the Dreamforgex sample: cinematic 3D scenes, intentional motion, layered depth, and a premium dark interface.

## Product surfaces

- **Marketplace:** discovery, categories, search, product detail pages, pricing, checkout.
- **Customer portal:** profile, orders, wallet ledger, transactions, entitlements, downloads, support, notifications.
- **Admin console:** products, categories, customers, orders, payment reconciliation, refunds, content, support, reporting, audit logs.
- **Platform services:** Supabase Auth and PostgreSQL, row-level security, storage, payment webhooks, secure digital delivery.

## Engineering principles

- Real data and real integrations; no fake checkout, fabricated metrics, or non-functional controls.
- Secure-by-default authorization and server-side validation.
- Immutable financial ledger entries and idempotent payment processing.
- Signed, expiring download URLs and explicit product entitlements.
- Responsive layouts, accessible contrast, keyboard support, and reduced-motion support.
- 3D and scroll effects are purposeful, progressively enhanced, and performance-aware.
- The catalogue is limited to legitimate, authorized digital products and services.

## Planned stack

- React, TypeScript, Vite
- Tailwind CSS, Framer Motion, GSAP / ScrollTrigger
- Three.js / React Three Fiber for selected cinematic scenes
- Supabase Auth, PostgreSQL, Storage, and Edge Functions
- Vitest, Testing Library, and Playwright

## Repository status

Milestone 1 — repository foundation and architecture.

Implementation will be added in staged, reviewable commits. Secrets must only be configured in deployment or local environment variables; never commit credentials.

## Local development

Setup instructions will be added with the application workspace in the next foundation commit.
