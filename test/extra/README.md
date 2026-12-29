# Extra tests

These test programs are not run by `npm test`, as they are slow and use random values. Run them after changing the
functions they test, and before a release.

### exactTest.js

Compares the results of the arithmetic methods, `pow` with an integer power, and the methods that round, compare, format
or convert a value, with those of exact calculations that use BigInt. It is adapted from the program of the same name in
[decimal.js](https://github.com/MikeMcl/decimal.js/tree/master/test/extra).

Each test has a random number of decimal places and a random rounding mode. Many of the arguments are chosen so that the
result is at, or very close to, a rounding boundary. It also checks that the arguments are not changed.

With `--range`, each test also has a small random `RANGE`, up to 30, to check that the limits are applied to the result
and not to any intermediate values. Only the operations that return a BigNumber are tested.

Not tested: the sign of a zero, `NaN` and `Infinity` as arguments, `toFormat` with a `groupSize` of zero and a non-zero
`secondaryGroupSize`, and `random`.

Requires Node.js 18.3 or later. It takes about half a minute.

It tests the CommonJS distributable, so build first. From the root directory:

```bash
npm run build
npm run test:exact
npm run test:exact -- div sqrt -n 100000

node test/extra/exactTest
node test/extra/exactTest --range
node test/extra/exactTest --file dist/bignumber.mjs
node test/extra/exactTest --help
```

The seed is shown at the start of each run. To repeat a run, use `--seed` with the same operations and options.

Each failure is shown as code that can be run, followed by both results. The exit code is 1 if there are any. The tests
of an operation are stopped early if one of them does not return.
