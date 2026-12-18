// Offline demo: two fake endpoints, one throttles every third call with 429.
// usage: node examples/simulated.js
import { createClient } from "../src/index.js";

let n = 0;
const fakeFetch = async (url) => {
  n++;
  if (url.includes("busy") && n % 3 === 0) {
    return new Response("slow down", { status: 429, headers: { "retry-after": "0.2" } });
  }
  return Response.json({ jsonrpc: "2.0", id: n, result: { served_by: new URL(url).host } });
};

const rpc = createClient({
  lanes: ["https://busy.example.com", "https://quiet.example.com"],
  rps: 10,
  fetch: fakeFetch,
});

const t0 = Date.now();
const results = await Promise.all(Array.from({ length: 20 }, () => rpc.call("getHeight")));
const byHost = results.reduce((m, r) => ({ ...m, [r.served_by]: (m[r.served_by] ?? 0) + 1 }), {});

console.log(`20 calls in ${Date.now() - t0} ms`);
console.log("served by", byHost);
console.log("stats    ", rpc.stats);
