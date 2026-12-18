```text
rpclanes

json-rpc client that spreads calls across several endpoints,
each with its own rate limits, and survives throttling.
zero dependencies. node 22+.

> the problem
  free and shared rpc endpoints throttle per endpoint and
  often per method. one url hits the limit; naive retries make
  it worse; some endpoints return incomplete data for certain
  methods.

> what it does
  - lanes: any number of endpoints, picked by who can serve
    soonest
  - token bucket per lane and per method class (heavy vs cheap
    calls)
  - 429, 5xx and "too many requests" errors: cool the lane,
    honour retry-after, retry on another lane
  - malformed request errors fail fast, never retried
  - lanes can be limited to the methods they answer correctly
  - per lane stats: ok, throttled, errors

> install
  npm install github:LORDMUNDY/rpclanes

> test
  npm test            13 tests, node:test, no dependencies
  npm run coverage    100% of lines, 95% gate in ci

> types
  typescript types included: src/index.d.ts
```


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
  lanes                         urls, or { url, rps, classes,
                                methods }
  rps               5           default rate per lane
  classOf           {}          method to class map
  classRps          {}          class to rate map
  maxAttempts       5           attempts before giving up
  baseBackoffMs     500         backoff start when no
                                retry-after
  maxBackoffMs      30000       backoff ceiling
  timeoutMs         15000       per request timeout
  fetch, now, sleep globals     injectable for tests

> result
  call(method, params) resolves with result, or rejects with
  RpcError { code, status, lane, method }

> design notes
  - throughput is the sum of the lanes. calls go to the lane
    whose bucket frees up first, so two endpoints at 4 rps act
    like one at 8.
  - throttling is not failure. a 429 cools only that lane for
    the retry-after window; the request moves on at once.
  - some errors must not be retried. a malformed request fails
    the same way everywhere; retrying it only burns quota.
  - not every endpoint is complete. some answer index queries
    with partial results. "methods" keeps a lane to calls it
    answers well.

mit license
```

```text
> examples
  npm run example     offline: one lane throttles, calls move
  npm run live -- <method> <urls>
                      real endpoints, see examples/live.js

> benchmark
  npm run bench       fake endpoint, 120 calls, 20 rps a lane

  lanes  seconds  calls/s
      1     5.95     20.2
      2     2.95     40.6
      3     1.95     61.5

  throughput grows with each lane; each lane keeps its limit.

> files
  src/index.js        the client, about 220 lines
  src/index.d.ts      typescript types
  test/               13 tests plus a type check
```

<p><a href="https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml"><img src="https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml/badge.svg" alt="ci"></a> <a href="https://github.com/LORDMUNDY/rpclanes/blob/main/LICENSE"><img src="https://img.shields.io/badge/license-mit-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" alt="license: mit"></a> <a href="https://nodejs.org"><img src="https://img.shields.io/badge/node-%3E%3D22-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff&logo=nodedotjs&logoColor=00e5ff" alt="node: >=22"></a> <a href="https://github.com/LORDMUNDY/rpclanes/blob/main/package.json"><img src="https://img.shields.io/badge/dependencies-0-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" alt="dependencies: 0"></a> <a href="https://github.com/LORDMUNDY/rpclanes/tree/main/test"><img src="https://img.shields.io/badge/tests-13%20passing-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" alt="tests: 13 passing"></a> <a href="https://github.com/LORDMUNDY/rpclanes/actions/workflows/ci.yml"><img src="https://img.shields.io/badge/coverage-100%25-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" alt="coverage: 100%"></a> <a href="https://github.com/LORDMUNDY/rpclanes/blob/main/src/index.d.ts"><img src="https://img.shields.io/badge/types-included-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff&logo=typescript&logoColor=00e5ff" alt="types: included"></a> <a href="https://github.com/LORDMUNDY/rpclanes/actions/workflows/codeql.yml"><img src="https://github.com/LORDMUNDY/rpclanes/actions/workflows/codeql.yml/badge.svg" alt="codeql"></a> <a href="https://github.com/LORDMUNDY/rpclanes/releases/latest"><img src="https://img.shields.io/badge/release-v1.1.0-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" alt="release: v1.1.0"></a></p>

<p><a href="https://github.com/LORDMUNDY"><img src="https://avatars.githubusercontent.com/u/370743645?v=4&s=40" width="20" height="20" alt="LORDMUNDY"></a><a href="https://github.com/LORDMUNDY"><img src="https://img.shields.io/badge/built%20by-LORDMUNDY-00e5ff?style=flat-square&labelColor=1c1c1c&color=00e5ff" height="20" alt="built by LORDMUNDY"></a></p>
