import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, resolve } from 'node:path';

import { VrStatusError } from './errors.js';
import { normalizeTokens, serializeTokens, type VrTokens } from './tokens.js';

export interface TokenStore {
  load(): Promise<VrTokens | null>;
  save(tokens: VrTokens): Promise<void>;
  clear(): Promise<void>;
}

function expandHome(filePath: string): string {
  return resolve(filePath.replace(/^~(?=$|\/)/, homedir()));
}

/** JSON file store, created with mode `600` and written atomically. */
export class FileTokenStore implements TokenStore {
  readonly filePath: string;

  constructor(filePath: string) {
    if (!filePath) throw new VrStatusError('A file path is required.');
    this.filePath = expandHome(String(filePath));
  }

  async load(): Promise<VrTokens | null> {
    let data: string;
    try {
      data = await readFile(this.filePath, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }

    try {
      return normalizeTokens(JSON.parse(data));
    } catch (err) {
      throw new VrStatusError(`Could not parse the token file at ${this.filePath}: ${(err as Error).message}`, {
        cause: err,
      });
    }
  }

  async save(tokens: VrTokens): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    await writeFile(tmp, `${JSON.stringify(serializeTokens(tokens), null, 2)}\n`, { mode: 0o600 });
    await rename(tmp, this.filePath);
    await chmod(this.filePath, 0o600).catch(() => undefined);
  }

  async clear(): Promise<void> {
    await rm(this.filePath, { force: true });
  }
}

/** In-memory store, useful for tests and for bots that load tokens from env. */
export class MemoryTokenStore implements TokenStore {
  private tokens: VrTokens | null;

  constructor(tokens: unknown = null) {
    this.tokens = normalizeTokens(tokens);
  }

  async load(): Promise<VrTokens | null> {
    return this.tokens;
  }

  async save(tokens: VrTokens): Promise<void> {
    this.tokens = normalizeTokens(tokens);
  }

  async clear(): Promise<void> {
    this.tokens = null;
  }
}
