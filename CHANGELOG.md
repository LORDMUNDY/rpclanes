# Changelog

All notable changes to this project are documented in this file.

## [1.0.0] - 2026-12-18

### Added
- `createClient`: JSON-RPC calls spread across lanes, each with token buckets per method class.
- Throttle handling: 429, 5xx and rate limit errors cool the lane, honour `Retry-After`, and retry on another lane.
- Request errors (-32700 to -32600) fail fast and are never retried.
- Lanes restricted to specific methods, per lane and per class rates, request timeouts.
- `TokenBucket` and `parseRetryAfter` exported for reuse.
