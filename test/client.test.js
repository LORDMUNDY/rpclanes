import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient, TokenBucket, RpcError, parseRetryAfter } from "../src/index.js";

// A scripted fetch: each lane URL has a queue of responses.
function scripted(plan) {
  const calls = [];
  const fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    calls.push({ url, method: body.method });
    const next = plan[url]?.shift();
    if (!next) throw new Error(`no scripted response for ${url}`);
    if (next instanceof Error) throw next;
    const { status = 200, json, headers = {} } = next;
    return {
      status, ok: status >= 200 && status < 300,
      headers: { get: (k) => headers[k.toLowerCase()] ?? null },
      json: async () => ({ jsonrpc: "2.0", id: body.id, ...json }),
    };
  };
  return { fetch, calls };
}

function fakeTime() {
  let t = 0;
  const slept = [];
  return { now: () => t, sleep: async (ms) => { slept.push(ms); t += ms; }, slept };
}

test("token bucket spaces requests at the configured rate", () => {
  let t = 0;
  const b = new TokenBucket(4, () => t);
  assert.deepEqual([b.reserve(), b.reserve(), b.reserve()], [0, 250, 500]);
  t = 1000;
  assert.equal(b.reserve(), 0);
});

test("returns the result from a healthy lane", async () => {
  const { fetch } = scripted({ "https://a": [{ json: { result: 42 } }] });
  const c = createClient({ lanes: ["https://a"], fetch, ...fakeTime() });
  assert.equal(await c.call("getSlot"), 42);
  assert.equal(c.stats.ok, 1);
});

test("429 moves the retry to another lane and honours Retry-After", async () => {
  const time = fakeTime();
  const { fetch, calls } = scripted({
    "https://a": [{ status: 429, headers: { "retry-after": "10" } }],
    "https://b": [{ json: { result: "ok" } }],
  });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...time });
  assert.equal(await c.call("getTransaction", ["sig"]), "ok");
  assert.deepEqual(calls.map((x) => x.url), ["https://a", "https://b"]);
  assert.equal(c.stats.throttled, 1);
  // lane a is cooling down for the Retry-After window
  assert.equal(c.stats.byLane.a.throttled, 1);
});

test("request errors are never retried", async () => {
  const { fetch, calls } = scripted({
    "https://a": [{ json: { error: { code: -32602, message: "invalid params" } } }],
    "https://b": [{ json: { result: "should not be used" } }],
  });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...fakeTime() });
  await assert.rejects(c.call("getBalance", ["bad"]), (e) => e instanceof RpcError && e.code === -32602);
  assert.equal(calls.length, 1);
});

test("rate limit errors inside a 200 response are treated as throttling", async () => {
  const { fetch, calls } = scripted({
    "https://a": [{ json: { error: { code: -32005, message: "Too many requests for a specific RPC call" } } }],
    "https://b": [{ json: { result: 7 } }],
  });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...fakeTime() });
  assert.equal(await c.call("getTransaction"), 7);
  assert.equal(calls.length, 2);
});

test("gives up after maxAttempts with the last error", async () => {
  const down = () => ({ status: 503 });
  const { fetch, calls } = scripted({ "https://a": Array.from({ length: 3 }, down) });
  const c = createClient({ lanes: ["https://a"], fetch, maxAttempts: 3, ...fakeTime() });
  await assert.rejects(c.call("getSlot"), (e) => e.status === 503);
  assert.equal(calls.length, 3);
  assert.equal(c.stats.failed, 1);
});

test("network errors cool the lane and retry", async () => {
  const { fetch } = scripted({
    "https://a": [new Error("ECONNRESET")],
    "https://b": [{ json: { result: true } }],
  });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...fakeTime() });
  assert.equal(await c.call("getHealth"), true);
});

test("per class rates: heavy methods wait on their own bucket", async () => {
  const time = fakeTime();
  const ok = () => ({ json: { result: 1 } });
  const { fetch } = scripted({ "https://a": Array.from({ length: 4 }, ok) });
  const c = createClient({
    lanes: ["https://a"], fetch, ...time,
    rps: 10, classOf: { getTransaction: "heavy" }, classRps: { heavy: 1 },
  });
  await c.call("getTransaction");
  await c.call("getTransaction");
  await c.call("getSlot");
  await c.call("getSlot");
  assert.deepEqual(time.slept, [1000, 100]); // heavy: 1 rps, default: 10 rps
});

test("lanes can be restricted to certain methods", async () => {
  const { fetch, calls } = scripted({
    "https://full": [{ json: { result: "sigs" } }],
    "https://tx": [],
  });
  const c = createClient({
    lanes: ["https://full", { url: "https://tx", methods: ["getTransaction"] }],
    fetch, ...fakeTime(),
  });
  assert.equal(await c.call("getSignaturesForAddress", ["addr"]), "sigs");
  assert.deepEqual(calls.map((x) => x.url), ["https://full"]);
});

test("parseRetryAfter handles seconds, dates and junk", () => {
  assert.equal(parseRetryAfter("3"), 3000);
  assert.equal(parseRetryAfter(null), null);
  assert.equal(parseRetryAfter("soon"), null);
  const now = () => Date.parse("2026-01-01T00:00:00Z");
  assert.equal(parseRetryAfter("Thu, 01 Jan 2026 00:00:05 GMT", now), 5000);
});

test("rejects an empty lane list", () => {
  assert.throws(() => createClient({ lanes: [] }), TypeError);
});

test("a 4xx other than 429 fails fast without retrying", async () => {
  const { fetch, calls } = scripted({ "https://a": [{ status: 403, json: {} }], "https://b": [{ json: { result: 1 } }] });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...fakeTime() });
  await assert.rejects(c.call("getHeight"), (err) => err instanceof RpcError && err.status === 403 && err.lane === "a");
  assert.equal(calls.length, 1);
  assert.equal(c.stats.failed, 1);
});

test("an application error from the server is returned, not retried", async () => {
  const { fetch, calls } = scripted({
    "https://a": [{ json: { error: { code: -32000, message: "block not available" } } }],
    "https://b": [{ json: { result: 1 } }],
  });
  const c = createClient({ lanes: ["https://a", "https://b"], fetch, ...fakeTime() });
  await assert.rejects(c.call("getBlock", [1]), (err) => err.code === -32000 && err.message === "block not available");
  assert.equal(calls.length, 1);
});
