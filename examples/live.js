// Spread calls across real JSON-RPC endpoints.
// usage: node examples/live.js <method> <https-url> [https-url ...]
import { createClient, RpcError } from "../src/index.js";

const [method, ...lanes] = process.argv.slice(2);
if (!method || lanes.length === 0) {
  console.error("usage: node examples/live.js <method> <https-url> [https-url ...]");
  process.exit(1);
}

const rpc = createClient({ lanes, rps: 2 });
const calls = Array.from({ length: lanes.length * 4 }, () => rpc.call(method));

const results = await Promise.allSettled(calls);
for (const r of results) {
  if (r.status === "fulfilled") console.log("ok    ", JSON.stringify(r.value).slice(0, 80));
  else console.log("error ", r.reason instanceof RpcError ? `${r.reason.lane}: ${r.reason.message}` : r.reason);
}
console.log(rpc.stats);
