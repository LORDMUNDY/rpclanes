```text
rpclanes

JSON-RPC client that spreads calls across several endpoints,
each with its own rate limits, and survives throttling.
Zero dependencies. Node 22+.

> the problem
  Free and shared RPC endpoints throttle per endpoint and often
  per method. One URL hits the limit; naive retries make it worse;
  some endpoints return incomplete data for certain methods.

> what it does
  - lanes: any number of endpoints, picked by who can serve soonest
  - token bucket per lane and per method class (heavy vs cheap calls)
  - 429, 5xx and "too many requests" errors: cool the lane,
    honour Retry-After, retry on another lane
  - malformed request errors fail fast, never retried
  - lanes can be limited to the methods they answer correctly
  - per lane stats: ok, throttled, errors

> install
  npm install github:LORDMUNDY/rpclanes

> test
  npm test        11 tests, node:test, no dependencies
```

[![ci](https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml/badge.svg)](https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml)

## Usage

```js
import { createClient } from "rpclanes";

const rpc = createClient({
  lanes: [
    "https://rpc-a.example.com",
    { url: "https://rpc-b.example.com", methods: ["getTransaction"] },
  ],
  rps: 4,                                // default class, per lane
  classOf: { getTransaction: "heavy" },  // method -> class
  classRps: { heavy: 1 },                // heavy calls: 1 per second per lane
});

const slot = await rpc.call("getSlot");
const tx = await rpc.call("getTransaction", [txId]);
console.log(rpc.stats);
```

## API

| Option | Default | Meaning |
|---|---|---|
| `lanes` | | URLs, or `{ url, rps, classes, methods }` objects |
| `rps` | `5` | default rate per lane |
| `classOf` | `{}` | method to class map |
| `classRps` | `{}` | class to rate map |
| `maxAttempts` | `5` | attempts before giving up |
| `baseBackoffMs` / `maxBackoffMs` | `500` / `30000` | exponential backoff with jitter when no Retry-After |
| `timeoutMs` | `15000` | per request timeout |
| `fetch`, `now`, `sleep` | globals | injectable for tests |

`call(method, params)` resolves with `result` or rejects with `RpcError` (`code`, `status`, `lane`, `method`).

## Design notes

- **Throughput is the sum of the lanes.** Calls go to the lane whose bucket frees up first, so two endpoints at 4 requests per second behave like one at 8.
- **Throttling is not failure.** A 429 cools only that lane for the Retry-After window; the request moves on immediately.
- **Some errors must not be retried.** A malformed request fails the same way everywhere. Retrying it only burns quota.
- **Not every endpoint is complete.** Some public endpoints answer index queries with partial results. `methods` keeps a lane to the calls it answers correctly.

Built by [LORDMUNDY](https://github.com/LORDMUNDY) · MIT License
