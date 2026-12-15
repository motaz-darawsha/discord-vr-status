<p align="center">
  <strong>discord-vr-status</strong><br/>
  <em>The green VR headset badge for Discord — from a CLI on your account, or as a module for any discord.js bot.</em>
</p>

<p align="center">
  <a href="https://github.com/motaz-darawsha/discord-vr-status/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/motaz-darawsha/discord-vr-status/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/motaz-darawsha/discord-vr-status/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/motaz-darawsha/discord-vr-status" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D18.17-339933?logo=node.js&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue" />
  <img alt="Runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen" />
</p>

---

## What it does

Discord shows a small headset icon next to your name when it believes your session is a VR
client. This project creates that session.

- **Account** — OAuth2 + PKCE login, a *headless session* kept alive for you. Verified in
  production; this is the reliable path.
- **Bot** — a zero-dependency module for **discord.js v14+** that adds the same indicator to
  a bot through a silent companion session. Experimental and documented as such.

Written in **TypeScript**, shipped as **CommonJS and ESM** with type definitions.

> [!IMPORTANT]
> The VR indicator is an undocumented Discord feature. The account path is verified; the
> bot path can be changed or ignored by Discord at any time. Nothing here is affiliated
> with Discord or Meta.

---

## Install

Installed straight from GitHub — this project is not published to npm:

```bash
npm install github:motaz-darawsha/discord-vr-status
```

Or run the CLI without installing anything:

```bash
npx github:motaz-darawsha/discord-vr-status login
```

Requirements: **Node.js 18.17+**. The bot companion uses the built-in `WebSocket` on
Node 22+; on older runtimes install the optional peer `ws`.

---

## Account

```bash
npx github:motaz-darawsha/discord-vr-status login
npx github:motaz-darawsha/discord-vr-status run
```

`login` prints an authorize URL. Approve it in any browser, copy the `oculus.com` redirect
URL and paste it back. Tokens land in `auth.json` (mode `600`) and refresh automatically.

From a phone or a headless server, split the flow in two:

```bash
# 1. print the URL and keep the pending login for 10 minutes
npx github:motaz-darawsha/discord-vr-status login

# 2. paste the oculus.com URL you were redirected to
npx github:motaz-darawsha/discord-vr-status login --url "https://oculus.com/oauth_account_linking/..."
```

From code:

```ts
import { VrStatus } from 'discord-vr-status';

const vr = new VrStatus({
  authFile: './auth.json',
  keepProcessAlive: true, // required outside a discord.js bot — see below
});

vr.on('ready', () => console.log('VR session live'));
vr.on('error', (error) => console.error(error.message));

await vr.start();
console.log('running — Ctrl+C to stop');

process.once('SIGINT', async () => {
  await vr.stop(); // deletes the session
  process.exit(0);
});
```

> [!IMPORTANT]
> `start()` only arms a timer, and that timer is `unref`'d unless `keepProcessAlive` is set.
> In a discord.js bot something else always holds the event loop, so the default is fine. In a
> standalone script the process exits the moment `start()` returns — set `keepProcessAlive: true`.

| Option | Default | Purpose |
|---|---|---|
| `authFile` | `$DISCORD_VR_AUTH_FILE`, `$AUTH_FILE_PATH`, then `./auth.json` | Token cache path |
| `tokenStore` | `FileTokenStore(authFile)` | Custom store implementation |
| `tokens` | `null` | Skip the file and pass tokens directly |
| `activity` | `{ name: "~~", type: 6, platform: "meta_quest" }` | What the session advertises |
| `intervalMs` | `60000` | Keep-alive interval |
| `maxBackoffMs` | `300000` | Backoff cap after repeated failures |
| `deleteSessionOnStop` | `true` | Delete the session on `stop()` |
| `keepProcessAlive` | `false` | Keep the event loop alive for the timer |
| `fetch` | global `fetch` | Custom fetch |
| `logger` | `null` | `(level, message) => void` |
| `clientId`, `redirectUri`, `scopes` | Meta application defaults | Point at your own OAuth app |

Methods: `start({ login })`, `stop({ deleteSession })`,
`login({ onAuthorizeUrl, readRedirectUrl, timeoutMs })`, `setActivity(activity)`, `status()`.
To finish a login somewhere else — a phone, a panel console — call `createLoginUrl()` and then
`completeLogin({ redirectUrl, verifier, state })`; that is what the two-step CLI above does.

Events: `ready`, `login`, `refreshed`, `stopped`, `error`.

Inside a discord.js bot:

```ts
import { attachVrStatus } from 'discord-vr-status';

attachVrStatus(client, { authFile: './auth.json' });
```

It starts the session on `clientReady` (or `ready`), stops it when the client is invalidated and
on `SIGINT`/`SIGTERM`, and accepts every `VrStatus` option plus:

| Option | Default | Purpose |
|---|---|---|
| `startOnReady` | `true` | Wait for the client instead of starting immediately |
| `login` | `false` | Run the interactive login when there is no token; leave it off in a bot |
| `handleProcessSignals` | `true` | Stop the session on `SIGINT`/`SIGTERM` |
| `readyEvents` | `["clientReady", "ready"]` | Events that trigger the start |
| `logger` | a console logger | Pass `false` to silence it |

`login` defaults to `false`, so a bot without an `auth.json` reports "Not authenticated"
instead of blocking on a prompt it cannot show.

| CLI flag | Default | Purpose |
|---|---|---|
| `--auth-file <path>` | `$DISCORD_VR_AUTH_FILE`, `$AUTH_FILE_PATH`, or `auth.json` | Token cache |
| `--interval <ms>` | `60000` | Keep-alive interval (min 10000) |
| `--name <text>` | `"~~"` | Activity name attached to the session |

`status` prints the auth file, authentication state, session state and token expiry.
`logout` deletes the session and the token file.

---

## Bot

```ts
import { Client, GatewayIntentBits, Events } from 'discord.js';
import { attachVrBot, withVrBotIdentity } from 'discord-vr-status/bot';

const client = new Client(
  withVrBotIdentity({ intents: [GatewayIntentBits.Guilds] }),
);

client.once(Events.ClientReady, () => {
  void attachVrBot(client); // one silent companion session, no activity text
});

client.login(process.env.DISCORD_BOT_TOKEN);
```

The companion is a **raw Gateway session**, not a discord.js client: the library re-sends
its own presence and Discord recomputes the client status away. It needs no messages, no
commands, no events.

| Export | Purpose |
|---|---|
| `withVrBotIdentity(options)` | Merges the VR identify properties into `ClientOptions` |
| `attachVrBot(client, options?)` | Starts the companion, returns `{ companion, stop }` (no `companion` when it is off) |
| `startVrCompanion(options)` | Opens the silent session directly |
| `sendVrPresence(client, overrides?)` | Sends one raw `op 3` presence |
| `keepVrPresence(client, options?)` | Repeats it, returns a stop function |
| `VR_BOT_IDENTIFY`, `VR_COMPANION_INTENTS`, `VrGatewaySession`, `VrStatusError` | Constants and types |

Options for `attachVrBot`: `companion` (default `true`), `token` (default
`client.token`), `refreshMs` (default `20000`), `intervalMs` (default `20000`, used instead of
`refreshMs` when `companion` is off), `activity` (default `null`, text-free), `WebSocket`,
`logger`.

With `companion: false` no second session is opened: the library only re-sends `op 3` on the
existing discord.js connection. That costs no extra token use, but Discord recomputes the client
status of a normal session far more aggressively, so the badge can drop between refreshes.

> [!WARNING]
> Bots cannot create headless sessions — Discord answers
> `403 Bots cannot use this endpoint`. The companion works by merging a second Gateway
> session into the same bot account. Treat it as experimental.

---

## Running as a service

Panel and container hosts give you a console, not a terminal, and they recreate the container on
restart. Three things follow:

- **Set `keepProcessAlive: true`** — otherwise the process exits right after `start()` and the
  host reports a crash loop.
- **Keep `auth.json` in the persistent working directory.** The tokens survive a restart. The
  session token inside may be stale; the client detects the rejection and opens a new session.
- **`login` needs a TTY.** It refuses to prompt without one, so use the two-step flow:

```bash
discord-vr-status login                       # prints the authorize URL
discord-vr-status login --url "<oculus-url>"  # finishes it within 10 minutes
```

From code, pass `readRedirectUrl` to `login()`: the default prompt throws when there is no TTY,
and a `readline` over a piped stdin is enough.

Installing straight from GitHub needs `git` inside the image. On a minimal Node image that is
missing, `npm install` fails before the package is ever fetched.

---

## How it works

`client_status` is a per-session value. Discord only creates `vr` for a **headless
session**, a session without a front-facing app.

- **Account** — Discord's OAuth2 flow against the Meta application (which is whitelisted
  for the private `activities.write` scope), then
  `POST /users/@me/headless-sessions`. Discord expires the session on its own schedule; every
  tick (60 s by default) re-sends it with the same token, and a token Discord rejects is
  replaced with a fresh session.
- **Bot** — one extra raw WebSocket that identifies as a VR client and sends
  `client_status: { vr: "online" }`. Discord merges the sessions of one bot, so the union
  exposes `vr` while the companion is connected.

Everything that was tried and rejected — ten identify-property combinations, activity
`platform`, custom status, `client_status` on the main session — is documented in the
source comments next to each mechanism.

---

## Project layout

```
src/
  constants.ts     endpoints, defaults, activity types
  errors.ts        VrStatusError
  tokens.ts        token normalization, serialization, expiry
  store.ts         FileTokenStore, MemoryTokenStore
  pkce.ts          PKCE, authorize URL, redirect parsing
  http.ts          OAuth2 token exchange and refresh
  session.ts       headless-session API
  client.ts        VrStatus (lifecycle, keep-alive, events)
  attach.ts        discord.js adapter for the account path
  cli.ts           discord-vr-status
  bot/
    identity.ts    VR identify properties
    presence.ts    raw presence payloads
    companion.ts   silent Gateway session
    index.ts       attachVrBot and the public bot API
test/              vitest suites (TypeScript)
dist/              build output (cjs, mjs, d.ts) — generated
```

`npm run build` emits `dist/index.*`, `dist/bot/index.*` and the CLI as `dist/cli.cjs` and
`dist/cli.mjs`, with source maps and declarations. `dist/` is committed on purpose: installing
from GitHub must not require a build step. CI fails if the committed output is stale.

---

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest
npm run build       # tsup
```

The test suite mocks `fetch` and the WebSocket, so it never touches Discord.

---

## Safety

- Tokens stay on your machine; there is no server, proxy or telemetry.
- `auth.json` is created with mode `600` and is git-ignored.
- Revoke from Discord → Settings → Authorized Apps at any time.

This project performs the same OAuth2 flow the official Meta integration performs. It does
not automate a user token (self-botting), modify clients, or run infrastructure for you.
Use it on your own account, at your own risk. See [SECURITY.md](SECURITY.md).

---

## License

[MIT](LICENSE)
