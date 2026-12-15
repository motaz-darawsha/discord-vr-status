/**
 * Pterodactyl panel example: keep the VR badge on your own account from a panel server.
 *
 * A panel console is not a terminal, so this process never prompts. Create auth.json on
 * your own computer (see README.md) and upload it next to this file.
 *
 *   npm install
 *   node index.mjs
 *
 * Stop the server from the panel: Pterodactyl sends SIGTERM and the session is deleted.
 */
import { join } from 'node:path';
import { VrStatus } from 'discord-vr-status';

const authFile = process.env.AUTH_FILE ?? join(process.cwd(), 'auth.json');
const intervalMs = Number.parseInt(process.env.INTERVAL_MS ?? '', 10);

const log = (level, message) => {
  process.stdout.write(`[${new Date().toISOString()}] ${level.toUpperCase()} ${message}\n`);
};

const vr = new VrStatus({
  authFile,
  ...(Number.isFinite(intervalMs) ? { intervalMs } : {}),
  // A panel starts one long-lived process; nothing else holds the event loop.
  keepProcessAlive: true,
  logger: log,
});

vr.on('ready', () => log('info', `VR session live (auth file: ${authFile})`));
vr.on('refreshed', ({ expiresAt }) => log('info', `access token refreshed, expires ${expiresAt ?? 'unknown'}`));
vr.on('error', (error) => log('error', error.message));

const snapshot = await vr.status();
if (!snapshot.authenticated) {
  log('error', `No Discord tokens in ${authFile}`);
  log('info', 'Create auth.json on your own computer and upload it here; see README.md.');
  process.exit(1);
}

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log('info', `${signal} received, deleting the VR session...`);
  try {
    await vr.stop(); // deleteSession defaults to true
  } catch (error) {
    log('error', `Could not delete the session: ${error.message}`);
  }
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await vr.start({ login: false });
} catch (error) {
  log('error', `Could not start: ${error.message}`);
  log('info', 'If the authorization was revoked, create a fresh auth.json and upload it.');
  process.exit(1);
}
log('info', 'Running. Stop the server from the panel to remove the badge.');
