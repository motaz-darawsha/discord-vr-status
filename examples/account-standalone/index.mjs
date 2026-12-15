/**
 * Standalone account example: log in once, keep the VR badge alive.
 *
 *   npm install
 *   npm start          # first run prompts for the OAuth redirect URL
 *   Ctrl+C             # deletes the headless session
 */
import { VrStatus } from 'discord-vr-status';

const vr = new VrStatus({
  authFile: process.env.AUTH_FILE ?? './auth.json',
  // Nothing else holds the event loop here: without this the process exits immediately.
  keepProcessAlive: true,
  logger: (level, message) => {
    process.stdout.write(`[${new Date().toISOString()}] ${level.toUpperCase()} ${message}\n`);
  },
});

vr.on('ready', () => console.log('VR session live — open your Discord profile to check the badge.'));
vr.on('refreshed', ({ expiresAt }) => console.log(`Access token refreshed, expires ${expiresAt}.`));
vr.on('error', (error) => console.error(`Error: ${error.message}`));

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  console.log(`\n${signal} received, deleting the VR session...`);
  try {
    await vr.stop(); // deleteSession defaults to true
  } catch (error) {
    console.error(`Could not stop cleanly: ${error.message}`);
  }
  process.exit(0);
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

// No tokens yet? start() runs the interactive login (needs a terminal).
try {
  await vr.start();
} catch (error) {
  console.error(`Could not start: ${error.message}`);
  process.exit(1);
}

console.log('Running. Press Ctrl+C to remove the badge.');
