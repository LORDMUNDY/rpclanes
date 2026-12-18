```text
rpclanes

json-rpc client that spreads calls across several endpoints,
each with its own rate limits, and survives throttling.
zero dependencies. node 22+.

> the problem
  free and shared rpc endpoints throttle per endpoint and often
  per method. one url hits the limit; naive retries make it worse;
  some endpoints return incomplete data for certain methods.

> what it does
  - lanes: any number of endpoints, picked by who can serve soonest
  - token bucket per lane and per method class (heavy vs cheap calls)
  - 429, 5xx and "too many requests" errors: cool the lane,
    honour retry-after, retry on another lane
  - malformed request errors fail fast, never retried
  - lanes can be limited to the methods they answer correctly
  - per lane stats: ok, throttled, errors

> install
  npm install github:lordmundy/rpclanes

> test
  npm test        11 tests, node:test, no dependencies
```

[![ci](https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml/badge.svg)](https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml)

```text
> usage
```

```js
import { createClient } from "rpclanes";

const rpc = createClient({
  lanes: [
    "https://rpc-a.example.com",
    { url: "https://rpc-b.example.com", methods: ["getTransaction"] },
  ],
  rps: 4,                               // default class, per lane
  classOf: { getTransaction: "heavy" }, // method -> class
  classRps: { heavy: 1 },               // heavy calls: 1 per second per lane
});

const slot = await rpc.call("getSlot");
const tx = await rpc.call("getTransaction", [txId]);
console.log(rpc.stats);
```

```text
> options
  lanes                         urls, or { url, rps, classes, methods }
  rps               5           default rate per lane
  classOf           {}          method to class map
  classRps          {}          class to rate map
  maxAttempts       5           attempts before giving up
  baseBackoffMs     500         backoff start when no retry-after
  maxBackoffMs      30000       backoff ceiling
  timeoutMs         15000       per request timeout
  fetch, now, sleep globals     injectable for tests

> result
  call(method, params) resolves with result, or rejects with
  RpcError { code, status, lane, method }

> design notes
  - throughput is the sum of the lanes. calls go to the lane whose
    bucket frees up first, so two endpoints at 4 rps act like one at 8.
  - throttling is not failure. a 429 cools only that lane for the
    retry-after window; the request moves on at once.
  - some errors must not be retried. a malformed request fails the
    same way everywhere; retrying it only burns quota.
  - not every endpoint is complete. some answer index queries with
    partial results. "methods" keeps a lane to calls it answers well.

built by lordmundy · mit license
```
