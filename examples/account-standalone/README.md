# Account: standalone script

Keeps the VR indicator on your own Discord account from one Node.js process.

Requires Node 22.4+.

## Run

```bash
npm install
npm start
```

The first run prints an authorize URL, waits for the `oculus.com` redirect URL, and saves
`auth.json` (mode `600`). Later runs reuse and refresh it.

Ctrl+C calls `vr.stop()`, which deletes the headless session and removes the badge.

## Options

| Environment variable | Default | Purpose |
|---|---|---|
| `AUTH_FILE` | `./auth.json` | Where the tokens live |

Change the activity name or interval in `index.mjs` (`activity`, `intervalMs`). The full option
list is in the main [README](../../README.md#account).
