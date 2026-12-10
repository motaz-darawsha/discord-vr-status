export interface VrStatusErrorOptions {
  status?: number;
  code?: string | number | null;
  body?: unknown;
  url?: string;
  cause?: unknown;
}

/** Error type for every failure raised by this package. */
export class VrStatusError extends Error {
  readonly status?: number;
  readonly code?: string | number | null;
  readonly body?: unknown;
  readonly url?: string;

  constructor(message: string, options: VrStatusErrorOptions = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'VrStatusError';
    this.status = options.status;
    this.code = options.code ?? null;
    this.body = options.body;
    this.url = options.url;
  }
}
