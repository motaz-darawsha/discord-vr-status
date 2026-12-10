# Security policy

## Reporting a vulnerability

Do not open a public issue. Use GitHub's private vulnerability reporting on this
repository, or email the maintainer listed in `package.json`.

Include the affected version, Node version, impact, and a minimal reproduction. Redact
every token.

## Secrets

| Secret | Where it lives | Scope |
|---|---|---|
| OAuth access + refresh token | `auth.json` (mode `600`) | `identify`, `activities.read`, `activities.write` |
| Bot token | your environment or token file | the bot |

They are only ever sent to `discord.com`. There is no telemetry and no remote service.

## If a token leaks

1. **Bot token** — Developer Portal → your application → Bot → *Reset Token*.
2. **OAuth token** — Discord → Settings → Authorized Apps → the Meta application →
   *Deauthorize*, then log in again.
3. Stop the CLI or companion process.

Deleting `auth.json` is not a revocation; deauthorize as well.

## Supported versions

Only the latest release receives fixes. This project is distributed from GitHub, not npm.
