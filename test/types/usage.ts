// Compile-only check of the public types: tsc --noEmit
import { createClient, RpcError, TokenBucket, parseRetryAfter, type ClientConfig } from "../../src/index.js";

const config: ClientConfig = {
  lanes: ["https://a.example.com", { url: "https://b.example.com", methods: ["getBlock"], classes: { heavy: 1 } }],
  rps: 4,
  classOf: { getBlock: "heavy" },
};

const rpc = createClient(config);

async function main(): Promise<void> {
  const height = await rpc.call<number>("getHeight");
  const doubled: number = height * 2;
  try {
    await rpc.call("getBlock", [doubled]);
  } catch (err) {
    if (err instanceof RpcError) console.log(err.code, err.status, err.lane, err.method);
  }
  const throttled: number = rpc.stats.byLane["a.example.com"]?.throttled ?? 0;
  console.log(throttled, rpc.lanes.join(","));
}

const wait: number = new TokenBucket(5).reserve();
const retry: number | null = parseRetryAfter("2");
console.log(wait, retry, main);

// @ts-expect-error lanes are required
createClient({});
// @ts-expect-error rps must be a number
createClient({ lanes: ["x"], rps: "fast" });
