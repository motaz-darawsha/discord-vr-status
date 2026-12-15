# Account — Pterodactyl panel

Runs the VR session inside a Pterodactyl server, and does the **one-time login from the panel
console itself**. You do not need a computer, a terminal, or SSH: the panel console is not a
TTY, but it sends what you type to the process's stdin, and this example reads the redirect URL
from there.

## 1. Create the server

- Egg: any generic **Node.js** egg. Node 18.17+ (22 recommended).
- Startup command:

  ```
  npm install --omit=dev --no-audit --no-fund && node index.mjs
  ```

  This installs the dependency on boot and then starts the example. If your egg does not allow
  editing the startup command, upload the files, use the egg's install button, and set the
  startup command to `node index.mjs`.

- 128 MB of memory is enough.

## 2. Upload the files

Using the panel File Manager, put these in `/home/container` (the persistent volume):

```
index.mjs
package.json
```

If the image has no `git`, replace the dependency in `package.json` with the tarball:

```json
"discord-vr-status": "https://github.com/motaz-darawsha/discord-vr-status/archive/refs/tags/v1.0.2.tar.gz"
```

## 3. Start the server and log in from the console

Press **Start**. The console prints:

```
[...] INFO No tokens found. Starting the one-time login.

1. Open this URL on your phone or any other device:

https://discord.com/oauth2/authorize?client_id=...
```

On your phone:

1. Open the URL and approve it with the Discord account you want the badge on.
2. The browser lands on an `oculus.com` page that shows an error. That is expected.
3. Copy the **full URL from the address bar**. It starts with `https://oculus.com/...` and
   contains `code=` and `state=`.
4. Go back to the panel, click the **console input box at the bottom**, paste the URL there and
   press Enter.

The console then shows:

```
[...] INFO Login saved. The session will start now.
[...] INFO VR headless session is live.
[...] INFO VR session live (auth file: /home/container/auth.json)
[...] INFO Running. Stop the server from the panel to remove the badge.
```

Open your Discord profile: the VR indicator is on the account.

> Do not reload the `oculus.com` page: that URL carries a one-time code. If the 10-minute login
> window expires, restart the server and a fresh URL is printed.

The console may echo what you paste. The code is one-time and bound to the PKCE verifier in the
process, but the panel host can read `auth.json` after login anyway — see **Security** below.

## 4. Restarts

`auth.json` persists in `/home/container`. Every later start skips the login and creates a new
session from the saved tokens. Delete `auth.json` in the File Manager if you want to log in with
a different account.

## 5. Stop

The panel **Stop** button sends `SIGTERM`. The example calls `vr.stop()`, which deletes the
headless session, so the badge disappears. A restart creates a fresh session from the same
`auth.json`.

If you delete the server without stopping it cleanly, the badge stays until Discord expires the
session. Start the server once more and stop it, or log out from any device that has the same
`auth.json`.

## If the console input is disabled

A few panels or console mods do not forward stdin to the process. In that case you need a shell
or SSH on the server:

```bash
npm install
npx discord-vr-status login --print-url --auth-file ./auth.json
# approve the URL, copy the oculus.com redirect, then:
npx discord-vr-status login --url "<oculus-url>" --auth-file ./auth.json
node index.mjs
```

`--print-url` exits cleanly without a TTY. The other fallback is to log in on any other device
and upload the resulting `auth.json` with the File Manager.

## Security

- Anyone with root on the panel (the host, an admin, a backup) can read `auth.json` and act as
  you. Use a panel you control.
- Revoke at any time: Discord → Settings → Authorized Apps → the Meta application →
  *Deauthorize*.
- The lock file `auth.json.lock` stops a second copy from fighting over the same session. Leave
  it enabled.
