#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Production-style local run (after `pnpm build`): embedded DB (if enabled) + realtime + `next start`.
process.argv.push("--prod");
await import("./dev.mjs");
