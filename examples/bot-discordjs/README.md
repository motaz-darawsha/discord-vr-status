# Bot: discord.js

Adds the VR indicator to a bot account through a second, silent Gateway session.

Requires Node 22.4+ and discord.js 14.

## Run

```bash
npm install
DISCORD_BOT_TOKEN=your-bot-token npm start
```

The bot only needs the `Guilds` intent. `withVrBotIdentity` adds the identifying properties
that make the companion look like a VR client, and `attachVrBot` opens the companion after
discord.js is ready. The companion asks for `Guilds` and `GuildPresences`; if Discord rejects
the presence intent (gateway close `4014`), it retries with `Guilds` only.

The bot token stays in the environment. Do not put it in `auth.json` or in the repository.

## What you should see

```
Logged in as MyBot#1234.
Companion connected; the VR badge is live on the bot account.
```

If the companion cannot connect, the error is printed instead of crashing the process. The
companion is experimental; Discord can remove the behavior at any time.

## No second session?

`attachVrBot(client, { companion: false })` only re-sends the presence on the existing
discord.js connection. It costs no extra connection, but the badge can drop between refreshes
because Discord recomputes a normal session's status. See the main
[README](../../README.md#bot).
