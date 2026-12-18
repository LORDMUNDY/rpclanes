```text
changelog

all notable changes to this project are documented here.

[1.1.0] 2026-12-18
  added
  - typescript types: src/index.d.ts, checked in ci with tsc
  - offline and live examples: npm run example, npm run live
  - throughput benchmark: npm run bench
  - coverage gate in ci: 95% of lines (currently 100%)
  - codeql analysis and dependabot
  - security policy, contributing guide, issue templates

[1.0.0] 2026-12-18
  added
  - createClient: calls spread across lanes, token buckets per method class
  - throttle handling: 429, 5xx and rate limit errors cool the lane,
    honour retry-after and retry on another lane
  - request errors (-32700 to -32600) fail fast, never retried
  - method restricted lanes, per lane and per class rates, timeouts
  - TokenBucket and parseRetryAfter exported
```
