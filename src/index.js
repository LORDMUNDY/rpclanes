/**
 * rpclanes: a JSON-RPC client that spreads calls across several endpoints
 * ("lanes"), each with its own rate limits, and survives throttling.
 *
 * Free and shared RPC endpoints throttle per endpoint and often per method.
 * Sending everything to one URL hits the limit; naive retries make it worse.
 * rpclanes gives every lane a token bucket per method class, picks the lane
 * that can serve soonest, backs off on 429 and 5xx (honouring Retry-After),
 * moves the retry to another lane, and never retries a request the server
 * rejected as malformed.
 */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class TokenBucket {
  /** @param {number} rps requests per second, > 0 */
  constructor(rps, now = Date.now) {
    if (!(rps > 0)) throw new RangeError("rps must be > 0");
    this.gap = 1000 / rps;
    this.next = 0;
    this.now = now;
  }
  /** Milliseconds until a token is available (0 if now). */
  wait() { return Math.max(0, this.next - this.now()); }
  /** Reserve the next token and return how long to wait for it. */
  reserve() {
    const t = this.now();
    const at = Math.max(t, this.next);
    this.next = at + this.gap;
    return at - t;
  }
}

export class RpcError extends Error {
  constructor(message, { code, status, lane, method } = {}) {
    super(message);
    this.name = "RpcError";
    this.code = code;
    this.status = status;
    this.lane = lane;
    this.method = method;
  }
}

/**
 * @param {object} cfg
 * @param {Array<string|{url:string, rps?:number, classes?:Record<string,number>, methods?:string[]}>} cfg.lanes
 * @param {number} [cfg.rps=5]                 default rate per lane for the "default" class
 * @param {Record<string,string>} [cfg.classOf] method -> class, e.g. { getTransaction: "heavy" }
 * @param {Record<string,number>} [cfg.classRps] class -> default rate, e.g. { heavy: 1 }
 * @param {number} [cfg.maxAttempts=5]
 * @param {number} [cfg.baseBackoffMs=500]
 * @param {number} [cfg.maxBackoffMs=30000]
 * @param {number} [cfg.timeoutMs=15000]
 * @param {typeof fetch} [cfg.fetch]
 * @param {()=>number} [cfg.now]
 * @param {(ms:number)=>Promise<void>} [cfg.sleep]
 */
export function createClient(cfg) {
  const now = cfg.now ?? Date.now;
  const doFetch = cfg.fetch ?? globalThis.fetch;
  const pause = cfg.sleep ?? sleep;
  const classOf = cfg.classOf ?? {};
  const classRps = { default: cfg.rps ?? 5, ...(cfg.classRps ?? {}) };
  const maxAttempts = cfg.maxAttempts ?? 5;
  const baseBackoff = cfg.baseBackoffMs ?? 500;
  const maxBackoff = cfg.maxBackoffMs ?? 30_000;
  const timeoutMs = cfg.timeoutMs ?? 15_000;

  if (!Array.isArray(cfg.lanes) || cfg.lanes.length === 0) throw new TypeError("lanes must be a non empty array");

  const lanes = cfg.lanes.map((l) => {
    const lane = typeof l === "string" ? { url: l } : { ...l };
    lane.host = hostOf(lane.url);
    lane.buckets = {};
    lane.cooldownUntil = 0;
    lane.failures = 0;
    const rates = { ...classRps, ...(lane.classes ?? {}) };
    if (lane.rps) rates.default = lane.rps;
    lane.rateFor = (cls) => rates[cls] ?? rates.default;
    return lane;
  });

  const stats = { calls: 0, ok: 0, throttled: 0, retried: 0, failed: 0, byLane: {} };
  let nextId = 1;

  const bucket = (lane, cls) => (lane.buckets[cls] ??= new TokenBucket(lane.rateFor(cls), now));
  const serves = (lane, method) => !lane.methods || lane.methods.includes(method);

  /** Pick the lane that can serve this method soonest, skipping the ones in `avoid` if possible. */
  function pickLane(method, cls, avoid) {
    const eligible = lanes.filter((l) => serves(l, method));
    if (eligible.length === 0) throw new RpcError(`no lane serves ${method}`, { method });
    const pool = eligible.filter((l) => !avoid.has(l)).length ? eligible.filter((l) => !avoid.has(l)) : eligible;
    let best = null, bestWait = Infinity;
    for (const l of pool) {
      const w = Math.max(bucket(l, cls).wait(), l.cooldownUntil - now());
      if (w < bestWait) { best = l; bestWait = w; }
    }
    return best;
  }

  async function post(lane, body) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      return await doFetch(lane.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  }

  function backoffMs(attempt, retryAfter) {
    const ra = parseRetryAfter(retryAfter, now);
    if (ra != null) return Math.min(ra, maxBackoff);
    const exp = Math.min(maxBackoff, baseBackoff * 2 ** (attempt - 1));
    return exp / 2 + Math.random() * (exp / 2);
  }

  /**
   * Call one JSON-RPC method. Resolves with `result`, rejects with RpcError.
   * @param {string} method
   * @param {unknown[]|object} [params]
   */
  async function call(method, params = []) {
    const cls = classOf[method] ?? "default";
    const tried = new Set();
    let lastErr;
    stats.calls++;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const lane = pickLane(method, cls, tried);
      tried.add(lane);
      const cool = lane.cooldownUntil - now();
      if (cool > 0) await pause(cool);
      const wait = bucket(lane, cls).reserve();
      if (wait > 0) await pause(wait);

      const laneStats = (stats.byLane[lane.host] ??= { ok: 0, throttled: 0, errors: 0 });
      let res;
      try {
        res = await post(lane, { jsonrpc: "2.0", id: nextId++, method, params });
      } catch (err) {
        laneStats.errors++;
        lastErr = new RpcError(`network error on ${lane.host}: ${err.message}`, { lane: lane.host, method });
        lane.cooldownUntil = now() + backoffMs(attempt);
        stats.retried++;
        continue;
      }

      if (res.status === 429 || res.status >= 500) {
        laneStats.throttled++;
        stats.throttled++;
        lane.cooldownUntil = now() + backoffMs(attempt, res.headers?.get?.("retry-after"));
        lastErr = new RpcError(`HTTP ${res.status} from ${lane.host}`, { status: res.status, lane: lane.host, method });
        stats.retried++;
        continue;
      }
      if (!res.ok) {
        laneStats.errors++;
        stats.failed++;
        throw new RpcError(`HTTP ${res.status} from ${lane.host}`, { status: res.status, lane: lane.host, method });
      }

      const body = await res.json();
      if (body.error) {
        const { code, message } = body.error;
        // -32700..-32600 are request errors: retrying elsewhere cannot fix them.
        if (code <= -32600 && code >= -32700) {
          laneStats.errors++;
          stats.failed++;
          throw new RpcError(message, { code, lane: lane.host, method });
        }
        // -32005 / "too many requests" style errors are throttling in disguise.
        if (code === -32005 || /too many|rate limit/i.test(message ?? "")) {
          laneStats.throttled++;
          stats.throttled++;
          lane.cooldownUntil = now() + backoffMs(attempt);
          lastErr = new RpcError(message, { code, lane: lane.host, method });
          stats.retried++;
          continue;
        }
        laneStats.errors++;
        stats.failed++;
        throw new RpcError(message, { code, lane: lane.host, method });
      }

      laneStats.ok++;
      stats.ok++;
      lane.failures = 0;
      return body.result;
    }

    stats.failed++;
    throw lastErr ?? new RpcError(`${method} failed`, { method });
  }

  return { call, stats, lanes: lanes.map((l) => l.host) };
}

export function parseRetryAfter(value, now = Date.now) {
  if (value == null || value === "") return null;
  const secs = Number(value);
  if (Number.isFinite(secs)) return Math.max(0, secs * 1000);
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - now()) : null;
}

function hostOf(url) {
  try { return new URL(url).host; } catch { return String(url); }
}
