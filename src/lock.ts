import { mkdir, open, readFile, rm } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname } from 'node:path';

import { VrStatusError } from './errors.js';

interface LockRecord {
  pid: number;
  host: string;
  startedAt: number;
}

/**
 * One process at a time per token file. Two instances sharing `auth.json` create
 * competing sessions and overwrite each other's token, and whichever stops first
 * deletes the session the other is still using.
 *
 * The lock is a file next to the token file. A holder that is a different host or a
 * dead pid is treated as stale: a panel recreates the container with a new hostname
 * and a recycled pid, and that must not brick the next boot.
 */
export class InstanceLock {
  readonly filePath: string;

  /** Lock files this process currently holds. A same-pid file outside it is stale. */
  private static readonly held = new Set<string>();

  private held = false;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  private static id(): string {
    return `${hostname()}:${process.pid}`;
  }

  private record(): string {
    const record: LockRecord = { pid: process.pid, host: hostname(), startedAt: Date.now() };
    return `${JSON.stringify(record)}\n`;
  }

  private async readRecord(): Promise<LockRecord | null> {
    try {
      const parsed = JSON.parse(await readFile(this.filePath, 'utf8')) as Partial<LockRecord>;
      return typeof parsed?.pid === 'number' ? (parsed as LockRecord) : null;
    } catch {
      return null;
    }
  }

  /** A holder counts as live only when it is this host and its pid still exists. */
  private async holderIsAlive(): Promise<boolean> {
    const holder = await this.readRecord();
    if (!holder) return false;
    if (holder.host !== hostname()) return false;
    // Same process: live only if one of our instances holds this exact file.
    if (holder.pid === process.pid) return InstanceLock.held.has(this.filePath);

    try {
      process.kill(holder.pid, 0);
      return true;
    } catch (err) {
      return (err as NodeJS.ErrnoException).code === 'EPERM';
    }
  }

  async acquire(): Promise<void> {
    if (this.held) return;
    await mkdir(dirname(this.filePath), { recursive: true });

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const handle = await open(this.filePath, 'wx', 0o600);
        try {
          await handle.writeFile(this.record());
        } finally {
          await handle.close();
        }
        this.held = true;
        InstanceLock.held.add(this.filePath);
        return;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
        if (await this.holderIsAlive()) break;
        await rm(this.filePath, { force: true });
      }
    }

    const holder = await this.readRecord();
    throw new VrStatusError(
      `Another instance already uses this token file${
        holder ? ` (pid ${holder.pid} on ${holder.host})` : ''
      }. Stop it first, or pass \`lock: false\` when only one process can run.`,
      { code: 'LOCKED' },
    );
  }

  async release(): Promise<void> {
    if (!this.held) return;
    this.held = false;
    InstanceLock.held.delete(this.filePath);

    const holder = await this.readRecord();
    if (holder && `${holder.host}:${holder.pid}` !== InstanceLock.id()) return;
    await rm(this.filePath, { force: true }).catch(() => undefined);
  }
}
