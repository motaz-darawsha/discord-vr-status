<p align="center">
  <strong>discord-vr-status</strong><br/>
  <em>The green VR headset badge for Discord, from a CLI on your account or as a module for a discord.js bot.</em>
</p>

<p align="center">
  <a href="https://github.com/motaz-darawsha/discord-vr-status/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/motaz-darawsha/discord-vr-status/actions/workflows/ci.yml/badge.svg" /></a>
  <a href="https://github.com/motaz-darawsha/discord-vr-status/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/motaz-darawsha/discord-vr-status" /></a>
  <img alt="Node" src="https://img.shields.io/badge/node-%3E%3D22.4-339933?logo=node.js&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue" />
  <img alt="Runtime dependencies" src="https://img.shields.io/badge/runtime%20deps-0-brightgreen" />
</p>

---

## What it does

Discord shows a small headset icon next to your name when it believes your session is a VR
client. This project creates that session.

- Account: OAuth2 with PKCE and a headless session kept alive for you. This path is verified in
  production.
- Bot: a module for discord.js 14 that adds the same indicator through a silent companion
  session. The bot path is experimental.

Written in TypeScript, shipped as CommonJS and ESM with type definitions.

> [!IMPORTANT]
> The VR indicator is an undocumented Discord feature. The bot path can be changed or ignored
> by Discord at any time. Nothing here is affiliated with Discord or Meta.

---

## Install

Install the tagged release from GitHub. The package is not published to npm:

```bash
npm install github:motaz-darawsha/discord-vr-status#v1.1.0
```

Or run the CLI without installing anything:

```bash
npx github:motaz-darawsha/discord-vr-status#v1.1.0 login
```

The commands below assume the package is installed, so `npx discord-vr-status` uses the local
binary. Pin the tag (`#v1.1.0`) instead of `main`: a branch moves, a tag does not.

Requires **Node.js 22.4+**. Node 18 and 20 are end-of-life. The companion uses the global
`WebSocket`, which is stable from Node 22.4, so it needs no extra package. The optional `ws`
peer remains as a fallback for runtimes that disable the built-in client.

discord.js 14.28 itself declares Node 18, but this project supports only the Node lines that
still receive security fixes. discord.js 15 is a pre-release that requires Node 24 and is not
supported yet.

---

## Account

```bash
npx discord-vr-status login
npx discord-vr-status run
```

`login` prints an authorize URL. Approve it in any browser, copy the `oculus.com` redirect
URL and paste it back. Tokens land in `auth.json` (mode `600`) and refresh automatically.

From a phone or a headless server, split the flow in two:

```bash
# 1. print the URL and keep the pending login for 10 minutes
npx discord-vr-status login --print-url

# 2. paste the oculus.com URL you were redirected to
npx discord-vr-status login --url "https://oculus.com/oauth_account_linking/..."
```

`--print-url` exits cleanly after printing, so it also works in a panel console with no TTY
(see [`examples/account-pterodactyl-panel`](examples/account-pterodactyl-panel)).

From code:

```ts
import { VrStatus } from 'discord-vr-status';

const vr = new VrStatus({
  authFile: './auth.json',
  keepProcessAlive: true, // required outside a discord.js bot; see below
});

vr.on('ready', () => console.log('VR session live'));
vr.on('error', (error) => console.error(error.message));

await vr.start();
console.log('running. Press Ctrl+C to stop.');

process.once('SIGINT', async () => {
  await vr.stop(); // deletes the session
  process.exit(0);
});
```

> [!IMPORTANT]
> `start()` only arms a timer, and that timer is `unref`'d unless `keepProcessAlive` is set.
> In a discord.js bot something else always holds the event loop, so the default is fine. In a
> standalone script the process exits the moment `start()` returns; set `keepProcessAlive: true`.

| Option | Default | Purpose |
|---|---|---|
| `authFile` | `$DISCORD_VR_AUTH_FILE`, `$AUTH_FILE_PATH`, then `./auth.json` | Token cache path |
| `tokenStore` | `FileTokenStore(authFile)` | Custom store implementation |
| `tokens` | `null` | Skip the file and pass tokens directly |
| `activity` | `{ name: "~~", type: 6, platform: "meta_quest" }` | What the session advertises |
| `intervalMs` | `60000` | Keep-alive interval; values below `10000` are raised to it |
| `maxBackoffMs` | `300000` | Backoff cap after repeated failures |
| `requestTimeoutMs` | `15000` | Abandon a request that hangs; `0` disables it |
| `deleteSessionOnStop` | `true` | Delete the session on `stop()` |
| `keepProcessAlive` | `false` | Keep the event loop alive for the timer |
| `lock` | `true` | Refuse to run when another process uses the same token file |
| `fetch` | global `fetch` | Custom fetch |
| `logger` | `null` | `(level, message) => void` |
| `clientId`, `redirectUri`, `scopes` | Meta application defaults | Point at your own OAuth app |

Methods: `start({ login })`, `stop({ deleteSession })`,
`login({ onAuthorizeUrl, readRedirectUrl, timeoutMs })`, `setActivity(activity)`, `status()`.
To finish a login somewhere else, such as a phone or a panel console, call `createLoginUrl()`
and then `completeLogin({ redirectUrl, verifier, state })`. The two-step CLI above does the same.

Events: `ready`, `login`, `refreshed`, `stopped`, `error`.

When Discord revokes the authorization, the loop stops on the first `invalid_grant` instead of
retrying forever, and the error asks for a new `login`. A network failure keeps retrying with
backoff. Two processes on the same token file would fight over the session, so the second exits
with `LOCKED`. Pass `lock: false` only when you know a single process runs.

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
| `--url <redirect-url>` | none | Finish a login started somewhere else |
| `--print-url` | off | Print the authorize URL and exit; finish later with `--url` |
| `--interval <ms>` | `60000` | Keep-alive interval (min 10000) |
| `--name <text>` | `"~~"` | Activity name attached to the session |

`status` prints the auth file, authentication state, session state and token expiry.
`logout` deletes the session on Discord and then the token file. Deleting the file without
`logout` leaves the badge on your profile until Discord expires the session.

---

## Bot

```ts
import { Client, GatewayIntentBits, Events } from 'discord.js';
import { attachVrBot, withVrBotIdentity } from 'discord-vr-status/bot';

const client = new Client(
  withVrBotIdentity({ intents: [GatewayIntentBits.Guilds] }),
);

client.once(Events.ClientReady, () => {
  // attachVrBot is async. Without the catch a missing token crashes the process.
  void attachVrBot(client).catch((error) => console.error('[vr]', error.message));
});

client.login(process.env.DISCORD_BOT_TOKEN);
```

The companion is a raw Gateway session, not a discord.js client. It re-sends its own presence,
and Discord recomputes the client status away. It does not need messages, commands, or events.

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
`refreshMs` when `companion` is off), `activity` (default `null`, text-free), `status`
(default `"online"`, the presence status the companion reports), `WebSocket`, `logger`.

The companion also stops itself when discord.js emits `invalidated`, so a re-login does not leave
it connected to the old session.

With `companion: false`, no second session opens. The library only re-sends `op 3` on the
existing discord.js connection. That costs no extra token use, but Discord recomputes the client
status of a normal session far more aggressively, so the badge can drop between refreshes.

> [!WARNING]
> Bots cannot create headless sessions; Discord answers
> `403 Bots cannot use this endpoint`. The companion works by merging a second Gateway
> session into the same bot account.

---

## Running as a service

Panel and container hosts give you a console, not a terminal, and they recreate the container on
restart. Four things follow:

- Set `keepProcessAlive: true`. Otherwise the process exits right after `start()` and the host
  reports a crash loop.
- Keep `auth.json` in the persistent working directory. The tokens survive a restart. The
  session token inside may be stale; the client detects the rejection and opens a new session.
- Do not start two copies. A panel that restarts before the old process dies would give you
  two sessions on one account, each overwriting the other's token. The default `lock` writes
  `<authFile>.lock` and the second process exits with `LOCKED`. A lock left by a dead pid on the
  same host is taken over automatically; a different hostname is treated as stale.
- The built-in login prompt needs a TTY. A panel console is not one, but it is stdin, so you
  can read the redirect yourself. The
  [Pterodactyl example](examples/account-pterodactyl-panel) does exactly that: it prints the
  authorize URL and reads the pasted redirect from the console. If you have a shell instead,
  use the two-step CLI:

```bash
discord-vr-status login --print-url --auth-file ./auth.json
discord-vr-status login --url "<oculus-url>" --auth-file ./auth.json
```

From code, pass `readRedirectUrl` to `login()`. A `readline` over a piped stdin is enough.

Installing straight from GitHub needs `git` inside the image. On a minimal Node image that is
missing, `npm install` fails before the package is ever fetched.

---

## Examples

Runnable examples live in [`examples/`](examples):

| Example | Use it for |
|---|---|
| [`account-standalone`](examples/account-standalone) | Local script, interactive login |
| [`account-pterodactyl-panel`](examples/account-pterodactyl-panel) | Panel host without a TTY: log in from the console, SIGTERM cleanup |
| [`bot-discordjs`](examples/bot-discordjs) | Adding the badge to a discord.js bot |

Each folder has its own `package.json` and README.

---

## How it works

`client_status` is a per-session value. Discord only creates `vr` for a headless session, a
session without a front-facing app.

- Account: Discord's OAuth2 flow against the Meta application (which is whitelisted for the
  private `activities.write` scope), then `POST /users/@me/headless-sessions`. Discord expires
  the session on its own schedule; every tick (60 s by default) re-sends it with the same token,
  and a token Discord rejects is replaced with a fresh session.
- Bot: one extra raw WebSocket that identifies as a VR client and sends
  `client_status: { vr: "online" }`. Discord merges the sessions of one bot, so the union
  exposes `vr` while the companion is connected.

The source comments next to each mechanism document what was tried and rejected: ten
identify-property combinations, activity `platform`, custom status, and `client_status` on the
main session.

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
  lock.ts          one-process-per-token-file lock
  client.ts        VrStatus (lifecycle, keep-alive, events)
  attach.ts        discord.js adapter for the account path
  cli.ts           discord-vr-status
  bot/
    identity.ts    VR identify properties
    presence.ts    raw presence payloads
    companion.ts   silent Gateway session
    index.ts       attachVrBot and the public bot API
test/              vitest suites (TypeScript)
examples/          runnable account and bot examples
dist/              build output (cjs, mjs, d.ts), generated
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
- Every request is bounded by `requestTimeoutMs`; a stalled socket cannot freeze the loop.
- Revoke from Discord → Settings → Authorized Apps at any time.

> [!WARNING]
> `auth.json` holds an access token **and a refresh token for your whole Discord account**. It is
> not a scoped API key, and there is no separate password. Anyone who can read the file,
> including root in a shared container, a panel operator, or a backup, can act as you until you
> revoke the app. Only run this on a machine you control, and never paste a real login into a
> public console you do not trust.

The default OAuth application is the one this project ships with, so every user authorizes the
same app. If you run this for a community, create your own Discord application and pass `clientId`
and `redirectUri`; then a problem with one app does not affect everyone else.

This project performs the same OAuth2 flow the official Meta integration performs. It does
not automate a user token (self-botting), modify clients, or run infrastructure for you.
Use it on your own account, at your own risk. See [SECURITY.md](SECURITY.md).

---

## License

[MIT](LICENSE)
