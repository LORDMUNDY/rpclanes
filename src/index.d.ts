export interface LaneConfig {
  url: string;
  /** Rate for the "default" class on this lane. */
  rps?: number;
  /** Per class rates on this lane, e.g. { heavy: 1 }. */
  classes?: Record<string, number>;
  /** Only these methods are sent to this lane. */
  methods?: string[];
}

export interface ClientConfig {
  lanes: ReadonlyArray<string | LaneConfig>;
  /** Default rate per lane for the "default" class. Default 5. */
  rps?: number;
  /** Method to class map, e.g. { getTransaction: "heavy" }. */
  classOf?: Record<string, string>;
  /** Class to rate map, e.g. { heavy: 1 }. */
  classRps?: Record<string, number>;
  /** Attempts before giving up. Default 5. */
  maxAttempts?: number;
  /** Backoff start when no Retry-After is given. Default 500. */
  baseBackoffMs?: number;
  /** Backoff ceiling. Default 30000. */
  maxBackoffMs?: number;
  /** Per request timeout. Default 15000. */
  timeoutMs?: number;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export interface LaneStats {
  ok: number;
  throttled: number;
  errors: number;
}

export interface ClientStats {
  calls: number;
  ok: number;
  throttled: number;
  retried: number;
  failed: number;
  byLane: Record<string, LaneStats>;
}

export interface Client {
  /** Call one JSON-RPC method. Resolves with `result`, rejects with RpcError. */
  call<T = unknown>(method: string, params?: unknown[] | Record<string, unknown>): Promise<T>;
  readonly stats: ClientStats;
  /** Lane hosts, in configuration order. */
  readonly lanes: string[];
}

export function createClient(config: ClientConfig): Client;

export class TokenBucket {
  constructor(rps: number, now?: () => number);
  /** Milliseconds until a token is available (0 if now). */
  wait(): number;
  /** Reserve the next token and return how long to wait for it. */
  reserve(): number;
}

export class RpcError extends Error {
  constructor(message: string, info?: { code?: number; status?: number; lane?: string; method?: string });
  readonly code?: number;
  readonly status?: number;
  readonly lane?: string;
  readonly method?: string;
}

/** Retry-After header value (seconds or HTTP date) in milliseconds, or null. */
export function parseRetryAfter(value: string | null | undefined, now?: () => number): number | null;
