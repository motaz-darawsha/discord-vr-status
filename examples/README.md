# Examples

Small, runnable examples for both paths. Every folder is self-contained: `cd` into it,
`npm install`, then follow its README.

| Example | What it does | Needs |
|---|---|---|
| [`account-standalone`](account-standalone) | Logs in and keeps the VR badge on your own account from a local script | Node 18.17+, a terminal |
| [`account-pterodactyl-panel`](account-pterodactyl-panel) | The same badge on a Pterodactyl panel: no TTY, persistent `auth.json`, SIGTERM cleanup | Node 18.17+, a panel |
| [`bot-discordjs`](bot-discordjs) | Adds the badge to a discord.js bot through the silent companion session | discord.js 14+, a bot token |

The examples install the tagged release:

```bash
npm install github:motaz-darawsha/discord-vr-status#v1.0.1
```

> [!WARNING]
> Every example except the bot one acts on a real Discord account. `auth.json` holds a
> refresh token for that account — see the threat model in [SECURITY.md](../SECURITY.md).
> Only run it on a machine you control, and stop the process (Ctrl+C / panel stop) to remove
> the badge.

## Why the Pterodactyl example is different

A panel console is not a terminal. It sends stdin to the running process, and the process
usually starts as `node index.mjs`, so the interactive `login` prompt has nothing to read from.
The panel example therefore expects `auth.json` to be created on your own computer and uploaded
to the server once. After that, the server only reads it.

The generic CLI supports the same split for any other headless host:

```bash
discord-vr-status login --print-url --auth-file ./auth.json   # exits 0, prints the URL
discord-vr-status login --url "<oculus-url>" --auth-file ./auth.json
```
