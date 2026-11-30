# Contributing to OpenFy

Thanks for helping make music software that belongs to everyone! 🎶

## Ground rules
- Be kind — see the [Code of Conduct](CODE_OF_CONDUCT.md).
- **No unlicensed content.** Never commit or upload copyrighted audio, artwork or lyrics you don't have rights to. Never add code that scrapes other streaming services or circumvents DRM.
- By contributing you agree your contribution is licensed under **AGPL-3.0-only**. New dependencies must have an AGPL-compatible license (MIT, BSD, ISC, Apache-2.0, MPL-2.0, LGPL…). Run `pnpm licenses list --prod` to check.
- Security issues: please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Development setup
```bash
pnpm install
pnpm bootstrap
pnpm dev
```
See the [README](README.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Before opening a pull request
```bash
pnpm typecheck
pnpm test                       # unit tests
pnpm build
pnpm test:e2e                   # with `pnpm start` running (RATE_LIMIT_SCALE=50 recommended)
```
- Keep PRs focused; explain the *why* in the description; include screenshots for UI changes (desktop + mobile).
- Add tests: pure logic goes in `packages/shared` with Vitest; user flows in `apps/web/e2e` with Playwright.
- Database changes: edit `packages/database/prisma/schema.prisma`, then create a migration with `pnpm --filter @openfy/database migrate:dev --name <change>` against a real Postgres (or `prisma migrate diff`), and commit it.
- Every API mutation must validate input with zod and go through `route()` so auth, CSRF, RBAC and rate limiting apply.
- Accessibility: keyboard reachable, labelled controls, visible focus, no information conveyed by colour alone.

## Where to start
Check `docs/ROADMAP.md` → *Next*, or issues labelled `good first issue`. Plugins and themes are great first contributions.
