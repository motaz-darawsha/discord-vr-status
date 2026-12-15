# Account — Pterodactyl panel

Runs the VR session inside a Pterodactyl server. The panel gives you a console, not a
terminal, so the login happens once on your own computer and the server only reads the
resulting `auth.json`.

## 1. Create the server

- Egg: any generic **Node.js** egg. Node 18.17+ (22 recommended).
- Startup command:

  ```
  npm install --omit=dev --no-audit --no-fund && node index.mjs
  ```

  This installs the dependency on boot and then starts the example. If your egg does not
  allow editing the startup command, upload the files and use the egg's install button
  instead, with the startup command `node index.mjs`.

- 128 MB of memory is enough.

## 2. Upload the files

Using the panel File Manager or SFTP, put these in `/home/container` (the persistent volume):

```
index.mjs
package.json
```

If the image has no `git`, replace the dependency in `package.json` with the tarball:

```json
"discord-vr-status": "https://github.com/motaz-darawsha/discord-vr-status/archive/refs/tags/v1.0.1.tar.gz"
```

## 3. Create `auth.json` on your computer

Run this where you have a terminal and a browser (Windows, macOS, Linux — Node 18.17+):

```bash
mkdir vr-login
cd vr-login
npx github:motaz-darawsha/discord-vr-status#v1.0.1 login --auth-file ./auth.json
```

Approve the URL, then paste the full `oculus.com` redirect URL. You now have `auth.json`
(mode `600`) in `vr-login/`. It contains the access and refresh tokens for your account.

Upload that file to `/home/container/auth.json` next to `index.mjs`.

> The file is a password. Upload it over SFTP/File Manager, not to a public URL, and keep it
> out of any backup you share.

## 4. Start the server

The console should show:

```
[...] INFO VR headless session is live.
[...] INFO VR session live (auth file: /home/container/auth.json)
[...] INFO Running. Stop the server from the panel to remove the badge.
```

Open your Discord profile: the VR indicator is on the account.

## 5. Stop

The panel **Stop** button sends `SIGTERM`. The example calls `vr.stop()`, which deletes the
headless session, so the badge disappears. A restart creates a fresh session from the same
`auth.json`.

If you delete the server without stopping it cleanly, the badge stays until Discord expires
the session. Run `logout` from any machine with the same `auth.json` to delete it:

```bash
npx github:motaz-darawsha/discord-vr-status#v1.0.1 logout --auth-file ./auth.json
```

## If your egg gives you a shell

When the startup command is a shell (or you have SSH), you can log in on the server itself:

```bash
npm install
npx discord-vr-status login --print-url --auth-file ./auth.json
# approve the URL, copy the oculus.com redirect, then:
npx discord-vr-status login --url "<oculus-url>" --auth-file ./auth.json
node index.mjs
```

`--print-url` exits cleanly without a TTY; that is what makes it usable in a panel console.

## Security

- Anyone with root on the panel (the host, an admin, a backup) can read `auth.json` and act as
  you. Use a panel you control.
- Revoke at any time: Discord → Settings → Authorized Apps → the Meta application →
  *Deauthorize*.
- The lock file `auth.json.lock` stops a second copy from fighting over the same session. Leave
  it enabled.
