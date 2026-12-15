#!/usr/bin/env node
import { mkdir, chmod, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';

import { VrStatus } from './client.js';
import { FileTokenStore } from './store.js';
import { VrStatusError } from './errors.js';

const USAGE = `discord-vr-status — give your Discord account the green VR indicator

Usage:
  discord-vr-status login   [--auth-file <path>] [--url <redirect-url>] [--print-url]
  discord-vr-status run     [--auth-file <path>] [--interval <ms>] [--name <text>]
  discord-vr-status status  [--auth-file <path>]
  discord-vr-status logout  [--auth-file <path>]
  discord-vr-status --help

Options:
  --auth-file <path>   Token cache file (default: $DISCORD_VR_AUTH_FILE, $AUTH_FILE_PATH or ./auth.json)
  --url <redirect-url> Finish a login started elsewhere (no terminal prompt needed)
  --print-url          Print the authorize URL and exit; finish later with --url
  --interval <ms>      Keep-alive interval in milliseconds (default: 60000)
  --name <text>        Activity name used for the VR session (default: "~~")
`;

interface ParsedValues {
  'auth-file'?: string;
  url?: string;
  interval?: string;
  name?: string;
  'print-url'?: boolean;
  help?: boolean;
}

const PENDING_TTL_MS = 10 * 60_000;

function parse(argv: string[]): { values: ParsedValues; positionals: string[] } {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      'auth-file': { type: 'string' },
      url: { type: 'string' },
      interval: { type: 'string' },
      name: { type: 'string' },
      'print-url': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  }) as { values: ParsedValues; positionals: string[] };
}

function makeStatus(values: ParsedValues, { keepProcessAlive = false } = {}): VrStatus {
  const intervalMs = values.interval ? Number(values.interval) : undefined;

  if (values.interval && (!Number.isFinite(intervalMs) || (intervalMs as number) < 10_000)) {
    throw new VrStatusError('--interval must be a number of milliseconds (>= 10000).');
  }

  return new VrStatus({
    authFile: values['auth-file'],
    intervalMs,
    keepProcessAlive,
    activity: values.name ? { name: values.name } : undefined,
    logger: (level, message) => {
      process.stderr.write(`[${new Date().toISOString()}] ${level.toUpperCase()} ${message}\n`);
    },
  });
}

function pendingPath(vr: VrStatus): string {
  if (!(vr.store instanceof FileTokenStore)) {
    throw new VrStatusError('Login needs the file token store (no custom tokenStore in the CLI).');
  }
  return `${vr.store.filePath}.login.json`;
}

async function cmdLogin(values: ParsedValues): Promise<void> {
  const vr = makeStatus(values);
  const file = pendingPath(vr);

  let request: { verifier: string; state: string; createdAt?: number; url?: string };

  if (values.url) {
    try {
      request = JSON.parse(await readFile(file, 'utf8')) as typeof request;
    } catch {
      throw new VrStatusError(
        'No pending login found. Run `discord-vr-status login` first to get the authorize URL.',
      );
    }
    if (Date.now() - (request.createdAt ?? 0) > PENDING_TTL_MS) {
      await rm(file, { force: true });
      throw new VrStatusError('The login link expired (10 minutes). Run the login command again.');
    }
  } else {
    const created = await vr.createLoginUrl();
    request = created;
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, `${JSON.stringify(created, null, 2)}\n`, { mode: 0o600 });
    // `mode` only applies when the file is created; an older, looser file would keep its mode.
    await chmod(file, 0o600).catch(() => undefined);

    process.stdout.write(
      `\n1. Open this URL in your browser (any device works):\n\n${created.url}\n\n` +
        '2. Log in to Discord and click "Authorize".\n' +
        '3. You will be redirected to an oculus.com page that shows an error. That is expected.\n' +
        '4a. On a computer: copy the FULL URL from the address bar and paste it below.\n' +
        '4b. On a phone / no terminal: copy the URL anywhere, then run the same command as\n' +
        `    discord-vr-status login --auth-file "${(vr.store as FileTokenStore).filePath}" --url "<paste-url>"\n` +
        '    within 10 minutes.\n\n',
    );
  }

  let input = values.url;

  if (!input && values['print-url']) return;

  if (!input) {
    if (!process.stdin.isTTY) {
      throw new VrStatusError(
        'No TTY available for the prompt. Finish with `login --url "<redirect-url>"` instead.',
      );
    }
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    try {
      input = await rl.question('Redirect URL (or just the code): ');
    } finally {
      rl.close();
    }
  }

  const result = await vr.completeLogin({
    redirectUrl: input.trim(),
    verifier: request.verifier,
    state: request.state,
  });

  await rm(file, { force: true });

  process.stdout.write(
    `\nLogged in. Tokens saved to ${vr.store instanceof FileTokenStore ? vr.store.filePath : 'the token store'}\n` +
      `Access token expires: ${result.expiresAt ?? 'unknown'}\n` +
      'Start it with: npx discord-vr-status run\n',
  );
}

async function cmdRun(values: ParsedValues): Promise<void> {
  const vr = makeStatus(values, { keepProcessAlive: true });
  const snapshot = await vr.status();

  if (!snapshot.authenticated) {
    throw new VrStatusError('Not authenticated. Run `discord-vr-status login` first.');
  }

  const shutdown = (): void => {
    process.stderr.write('\nStopping, deleting the VR session...\n');
    void vr
      .stop()
      .then(() => process.exit(0))
      .catch((err: Error) => {
        process.stderr.write(`Could not stop cleanly: ${err.message}\n`);
        process.exit(1);
      });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  await vr.start({ login: false });
  process.stdout.write(
    'VR session is live. Other users now see the VR indicator on your account. Press Ctrl+C to stop.\n',
  );
}

async function cmdStatus(values: ParsedValues): Promise<void> {
  const vr = makeStatus(values);
  const snapshot = await vr.status();

  const expiresIn = snapshot.expiresInMs;
  const days = expiresIn === null ? null : Math.floor(expiresIn / 86_400_000);
  const hours = expiresIn === null ? null : Math.floor((expiresIn % 86_400_000) / 3_600_000);
  const minutes = expiresIn === null ? null : Math.floor((expiresIn % 3_600_000) / 60_000);

  process.stdout.write(
    `auth file:      ${snapshot.authFile ?? '(custom store)'}\n` +
      `authenticated:  ${snapshot.authenticated ? 'yes' : 'no'}\n` +
      `session active: ${snapshot.sessionActive ? 'yes' : 'no'}\n` +
      `token expires:  ${snapshot.expiresAt ?? 'unknown'}\n` +
      `expires in:     ${days === null ? 'unknown' : `${days}d ${hours}h ${minutes}m`}\n` +
      (snapshot.lastError ? `last error:    ${snapshot.lastError}\n` : ''),
  );
}

async function cmdLogout(values: ParsedValues): Promise<void> {
  const vr = makeStatus(values);
  const snapshot = await vr.status();
  if (!snapshot.authenticated && !snapshot.sessionActive) {
    throw new VrStatusError('Not logged in.');
  }

  await vr.stop();
  await vr.store.clear();
  process.stdout.write(
    `Logged out. Removed ${vr.store instanceof FileTokenStore ? vr.store.filePath : 'the token store'}.\n`,
  );
}

async function main(argv: string[]): Promise<void> {
  const { values, positionals } = parse(argv);
  if (values.help || positionals.length === 0) {
    process.stdout.write(USAGE);
    return;
  }

  switch (positionals[0]) {
    case 'login':
      return cmdLogin(values);
    case 'run':
      return cmdRun(values);
    case 'status':
      return cmdStatus(values);
    case 'logout':
      return cmdLogout(values);
    default:
      process.stderr.write(`Unknown command: ${positionals[0]}\n\n${USAGE}`);
      process.exitCode = 1;
  }
}

main(process.argv.slice(2)).catch((err: unknown) => {
  process.stderr.write(`Error: ${(err as Error).message}\n`);
  if (process.env.DEBUG) process.stderr.write(`${(err as Error).stack}\n`);
  process.exitCode = 1;
});
