```text
contributing

> setup
  node 22 or newer. no dependencies to install.

  npm test            run the test suite
  npm run coverage    tests with a 95% line coverage gate
  npm run example     offline demo
  npm run bench       throughput with 1, 2 and 3 lanes

> rules
  - zero runtime dependencies
  - every behaviour change comes with a test
  - public api changes update src/index.d.ts and the readme
  - commits follow conventional commits: feat, fix, docs, test,
    build, ci, chore

> pull requests
  open an issue first for anything larger than a fix, so the
  design can be agreed before the code is written.
```
