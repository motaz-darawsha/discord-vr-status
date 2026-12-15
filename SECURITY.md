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

`auth.json` is not a scoped API key: the refresh token can mint new access tokens for the
account until the authorization is revoked. Treat the file exactly like a password.

## Threat model

- **Shared hosts.** A container, panel or CI runner where another person has root can read
  `auth.json` and act as you. The mode `600` only protects against other unprivileged users on
  the same machine. Run this on a host you control.
- **Consoles.** `login` prints a URL and accepts the redirect URL back. Pasting a real login into
  a console that the host operator can read hands them the session.
- **One process per token file.** Two instances on one `auth.json` create competing sessions and
  overwrite each other's token. `<authFile>.lock` prevents it; do not set `lock: false` on a
  shared host.
- **Network stalls.** Every Discord request is bounded by `requestTimeoutMs` (15 s) and is
  abandoned, so a blackholed connection cannot silently freeze the keep-alive loop.
- **Bot tokens.** A bot token is full control of the bot (messages, guild actions). Keep it in
  the environment or a file you control, never in `auth.json`.

## If a token leaks

1. **Bot token** — Developer Portal → your application → Bot → *Reset Token*.
2. **OAuth token** — Discord → Settings → Authorized Apps → the Meta application →
   *Deauthorize*, then log in again.
3. Stop the CLI or companion process.

Deleting `auth.json` is not a revocation; deauthorize as well. `discord-vr-status logout`
deletes the live headless session and the token file, but it cannot revoke the OAuth grant —
only the Deauthorize button does that.

## Supported versions

Only the latest release receives fixes. Releases are published to npm (`discord-vr-status`) and
tagged on GitHub; install a tagged version rather than tracking `main`.
