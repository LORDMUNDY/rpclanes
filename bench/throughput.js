// Throughput with 1, 2 and 3 lanes against a fake endpoint (no network).
// usage: node bench/throughput.js
import { createClient } from "../src/index.js";

const CALLS = 120;
const RPS = 20; // per lane

const fakeFetch = async () => Response.json({ jsonrpc: "2.0", id: 1, result: 0 });

console.log(`${CALLS} calls, ${RPS} rps per lane`);
console.log("lanes  seconds  calls/s");
for (const count of [1, 2, 3]) {
  const lanes = Array.from({ length: count }, (_, i) => `https://lane${i + 1}.example.com`);
  const rpc = createClient({ lanes, rps: RPS, fetch: fakeFetch });
  const t0 = performance.now();
  await Promise.all(Array.from({ length: CALLS }, () => rpc.call("ping")));
  const secs = (performance.now() - t0) / 1000;
  console.log(`${String(count).padStart(5)}  ${secs.toFixed(2).padStart(7)}  ${(CALLS / secs).toFixed(1).padStart(7)}`);
}
