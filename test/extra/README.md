# Extra tests

These tests are not run by `npm test`, as they are slow, use random values, and require Python. Run them after changing
the functions they test, and before a release.

### mpmathTest.py

Compares the results of the arithmetic methods, `naturalExponential`, `naturalLogarithm`, and the methods that round,
compare, format or convert a value, with those of Python.

The expected results of `exp`, `ln`, and `pow` with a non-integer power, are calculated by the Python library
[mpmath](https://mpmath.org), using as many digits as it takes to be certain of the rounding. The results of the other
operations are exact, or are rounded from an exact fraction, so Python's `Fraction` is used for them.

Each test has a random number of decimal places and a random rounding mode. Many of the arguments are chosen so that the
result is at, or very close to, a rounding boundary. It also checks that the arguments and the settings are not changed.

With `--range`, each test also has a small random `RANGE`, up to 30, to check that the limits are applied to the result
and not to any intermediate values. Only the operations that return a BigNumber are tested. There are some known
failures, in `div`, `pow`, `powmod`, `dp` and `fromBase`.

Not tested: the sign of a zero, `NaN` and `Infinity` as arguments, `random`, `fromFormat`, and `pow` with an integer
power and a non-zero `POW_PRECISION`.

Requires Node.js, and Python 3.8 or later with mpmath (`pip install mpmath`). It takes about a minute with eight cores.

It tests the CommonJS distributable, so build first. From the root directory:

```bash
npm run build
npm run test:mpmath
npm run test:mpmath -- div sqrt -n 100000

python3 test/extra/mpmathTest.py
python3 test/extra/mpmathTest.py exp ln powreal -j 4
python3 test/extra/mpmathTest.py --range
python3 test/extra/mpmathTest.py --file dist/bignumber.mjs
python3 test/extra/mpmathTest.py --help
```

On Windows, use `python` rather than `python3` if necessary.

The seed is shown at the start of each run. To repeat a run, use `--seed` with the same `--number` and `--range` options.

Each failure is shown as code that can be run, followed by both results. The exit code is 1 if there are any. A test that
does not return within a minute is a failure, and the rest of its batch of a thousand tests is not run.
