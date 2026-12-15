# Examples

Small, runnable examples for both paths. Every folder is self-contained: `cd` into it,
`npm install`, then follow its README.

| Example | What it does | Needs |
|---|---|---|
| [`account-standalone`](account-standalone) | Logs in and keeps the VR badge on your own account from a local script | Node 22.4+, a terminal |
| [`account-pterodactyl-panel`](account-pterodactyl-panel) | The same badge on a Pterodactyl panel: no TTY, persistent `auth.json`, SIGTERM cleanup | Node 22.4+, a panel |
| [`bot-discordjs`](bot-discordjs) | Adds the badge to a discord.js bot through the silent companion session | Node 22.4+, discord.js 14, a bot token |

The examples install the tagged release:

```bash
npm install github:motaz-darawsha/discord-vr-status#v1.1.1
```

> [!WARNING]
> Every example except the bot one acts on a real Discord account. `auth.json` holds a
> refresh token for that account. See the threat model in [SECURITY.md](../SECURITY.md).
> Only run it on a machine you control, and stop the process (Ctrl+C / panel stop) to remove
> the badge.

## Why the Pterodactyl example is different

A panel console is not a terminal, so the CLI's built-in prompt refuses to run there. The
console does send what you type to the process's stdin. The panel example therefore logs in
without any TTY: it prints the authorize URL, reads the pasted `oculus.com` redirect with
`readline` over stdin, and saves `auth.json`. No computer or SSH required.

The CLI's two-step flow is still there for hosts where you do have a shell:

```bash
discord-vr-status login --print-url --auth-file ./auth.json   # exits 0, prints the URL
discord-vr-status login --url "<oculus-url>" --auth-file ./auth.json
```
