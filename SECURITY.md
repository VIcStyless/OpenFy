# Security Policy

## Supported versions
Only the latest release of OpenFy receives security fixes during the 0.x series.

## Reporting a vulnerability
**Please do not open public issues for security problems.** Use GitHub's *Private vulnerability reporting* on this repository (Security → Report a vulnerability). Include:
- affected version/commit and deployment type,
- steps to reproduce or a proof of concept,
- impact assessment.

We aim to acknowledge reports within 72 hours and to ship a fix or mitigation within 30 days for high-severity issues. We're happy to credit reporters.

## Scope highlights
In scope: authentication & sessions, authorization/RBAC bypass, CSRF, XSS, injection, upload handling, plugin sandbox escapes, realtime token forgery, data exposure between users, local-file privacy.
Out of scope: denial of service via resource exhaustion on self-hosted instances without a reverse proxy, findings requiring a compromised server, and the deliberately weak **demo credentials** created by the development seed (change them in production).

## Hardening guidance for operators
See [docs/SELF_HOSTING.md → Hardening checklist](docs/SELF_HOSTING.md#hardening-checklist) and [docs/ARCHITECTURE.md → Security model](docs/ARCHITECTURE.md#security-model).
