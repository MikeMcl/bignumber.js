#### 11.3.0

* Unreleased
* #268 Add `naturalExponential` (`exp`) and `naturalLogarithm` (`ln`) methods.
* #268 `exponentiatedBy`: support non-integer exponents. Previously, an exception was thrown. It still is if a modulus is specified.
* [BUGFIX] #430 `exponentiatedBy`: fix the result being `NaN` or `±Infinity` if a modulus is specified and an intermediate value is outside `RANGE`.
* [BUGFIX] #422 Constructor: don't accept a string without numerals, e.g. `''`, `'-'` or `'.'`, if a base is specified. Previously, the result was zero.
* [BUGFIX] Constructor: don't accept a sign after a base prefix, e.g. `'0x-1'`.
* [BUGFIX] #432 `exponentiatedBy`: fix the rounding if `POW_PRECISION` is not `0` and the digits discarded from intermediate values affect it.
* [BUGFIX] #433 `config`: return a copy of `FORMAT`, so that the object returned can be used to restore it. Changing the properties of the returned `FORMAT` object no longer changes the configuration.
* Constructor: don't accept a string with a leading dot if a base is specified, e.g. use `'0.8'`, not `'.8'`. A leading dot was already invalid after a base prefix.
* Constructor: accept an object, except an array or typed array, whose string value is a valid number, e.g. a *decimal.js* number. Previously, this was only if `STRICT` was `false`.
* Constructor: `STRICT` no longer affects which values are valid, only whether an invalid value throws or gives `NaN`. If it is `false`, an array, or any value that is not a string if a base is specified, is now `NaN`. Previously, e.g. `BigNumber([10])` was `10` and `BigNumber(11, 2)` was `3`.
* Make the wording of error messages consistent: `Object expected` is now `Argument not an object`, `String expected` is now `Not a string`, and `BigNumber, string, number, or BigInt expected` is now `Not a number`.
* Replace the `test:exact` script with `test:mpmath`, which compares the results of random tests with those of Python and mpmath.
* Add a benchmark, *perf/bench.js*, and *perf/bench.html* for browsers.
* Docs: fix the default value of `RANGE`, and its examples.

#### 11.2.0

* 30/12/26
* [BUGFIX] #412 `toString`: fix rounding for odd bases.
* [BUGFIX] #414 `toFixed`: fix zero being rounded up to a power of ten if `dp` is negative.
* [BUGFIX] #416 `toFormat`: treat `$` in `fractionGroupSeparator` literally.
* [BUGFIX] #417 `sum`: return `-0` if all the arguments are `-0`.
* [BUGFIX] #420 `toFraction`: fix infinite loop if `ROUNDING_MODE` is `ROUND_FLOOR`.
* [BUGFIX] #423 `toExponential`, `toFixed`, `toFormat`, `toPrecision` and `toBigInt`: don't throw if rounding takes the value beyond `RANGE`.
* [BUGFIX] #424 `modulo`: don't throw if the quotient is outside `RANGE`.
* [BUGFIX] #426 `exponentiatedBy`: fix the result, or its sign if zero, for some values of `MODULO_MODE` if a modulus is specified.
* [BUGFIX] #427 `fromFormat`: don't throw if the suffix is absent and is one character longer than the string.
* [BUGFIX] #429 `shiftedBy`: apply `RANGE` to the result only, not to the power of ten.
* [BUGFIX] `toFormat` and `fromFormat`: use the value in `FORMAT` for any option that is `undefined`.
* Check the `c`, `e` and `s` properties of BigNumber-like objects passed to the constructor. Previously, an object parsed from untrusted JSON could cause a method to never return.
    An invalid object now throws, or gives `NaN` if `STRICT` is `false`.
* #411 `toFormat`: don't group digits if `groupSize` is `0` and `secondaryGroupSize` is not.
* `toFormat`: if `dp` is `[min, max]`, remove any trailing zeros left by rounding, e.g. `1.99999` with `[0, 2]` is now `'2'` not `'2.00'`.
* #418 Speed up the comparison methods by not copying BigNumber arguments.
* #343 Add a link to *eslint-plugin-big-number-rules* to the README.
* Add tests against exact BigInt calculations, `npm run test:exact`, and exit with a failing status if any test fails.

#### 11.1.5

* 05/07/26
* #409 `toFraction` returning a sub-optimal rational approximation.

#### 11.1.4

* 16/06/26
* [BUGFIX] #407 Fix `toFormat` duplicating the fraction when `groupSize` is `0`.

#### 11.1.3

* 05/06/26
* #406 Fix `EXPONENTIAL_AT` default value documentation.

#### 11.1.2

* 30/05/26
* [BUGFIX] #405 Fix invalid `toFormat` output for `-0`.

#### 11.1.1

* 02/05/26
* Docs: fix version number and `decimalPlaces` API description.

#### 11.1.0

* 30/04/26
* #401 `BigNumber.sum`: return zero if there are no arguments.
* #352 Add `toBigInt` method.
* #286 Add `fromFormat` method.
* #262 `decimalPlaces`, `toFixed` and `toFormat`: support negative decimal places.
* #260 `toFormat`: support minimum/maximum decimal places.
* `toFormat`: fallback to `FORMAT` for each property not in `options`.
* [BUGFIX] #342 Large `DECIMAL_PLACES` causing slow hex integer base conversion.
* Typescript: add *test_api.ts* to improved typed API test coverage.

#### 11.0.0

* 14/04/26
* Add `STRICT` configuration option:
    if `true` (default), throw an exception on invalid input.
    if `false`, return `NaN` on invalid input.
* `toFraction`: return `[1, 0]` for `Infinity` and `[0, 0]` for `NaN`.
* Support underscores as separators.
* If a base is supplied, reject non-finite values and base prefixes.

#### 10.0.2

* 24/02/26
* Reinstate *README.md* links.

#### 10.0.1

* 24/02/26
* Commit *dist* folder.

#### 10.0.0

* 23/02/26
* Implement targeted builds for ES modules, CommonJS, and browser (global assignment). 
* Add CI workflow.
* Add type declaration import tests.
* Remove `BigNumber.DEBUG`, so the behaviour is now always as if it was `true`:
    throw on invalid input instead of returning `NaN`, and
    always validate the `c`, `e`, and `s` properties of objects passed to `isBigNumber`
* Don't call `toString` on any arbitrary object passed to the constructor.
* Require a BigNumber value to be a string if a base is also passed.
* Add `toObject` prototype method which returns a plain object with `c`, `e`, and `s` properties.
* Remove *.npmignore*, as `files` in *package.json* is used. Add *.gitignore*.
* Normalise line endings and add *.gitattributes*.
* Add typescript to `devDependencies`.

#### 9.3.1

* 11/07/25
* [BUGFIX] #388 `toPrecision` fix.

#### 9.3.0

* 19/04/25
* Refactor type declarations:
* Rename *bignumber.d.ts* to *types.d.ts*.
* Rename *bignumber.d.cts* to *bignumber.d.ts*.
* Add `export as namespace` to *bignumber.d.ts*.
* Remove subpath exports from *package.json*.
* Refactor named export from *bignumber.d.mts*.
* #383 Remove `?` from static `BigNumber` and `default` properties.
* Add blank lines after titles in *CHANGELOG.md*.

#### 9.2.1

* 08/04/25
* #371 #382 Add `BigNumber` as named export.

#### 9.2.0

* 03/04/25
* #355 Support `BigInt` argument.
* #371 Provide separate type definitions for CommonJS and ES modules.
* #374 Correct `comparedTo` return type.

#### 9.1.2

* 28/08/23
* #354 Amend `round` to avoid bug in v8 Maglev compiler.
* [BUGFIX] #344 `minimum(0, -0)` should be `-0`.

#### 9.1.1

* 04/12/22
* #338 [BUGFIX] `exponentiatedBy`: ensure `0**-n === Infinity` for very large `n`.

#### 9.1.0

* 08/08/22
* #329 Remove `import` example.
* #277 Resolve lint warnings and add number `toString` note.
* Correct `decimalPlaces()` return type in *bignumber.d.ts*.
* Add ES module global `crypto` example.
* #322 Add `exports` field to *package.json*.
* #251 (#308) Amend *bignumber.d.ts* to allow instantiating a BigNumber without `new`.

#### 9.0.2

* 12/12/21
* #250 [BUGFIX] Allow use of user-defined alphabet for base 10.
* #295 Remove *bignumber.min.js* and amend *README.md*.
* Update *.travis.yml* and *LICENCE.md*.

#### 9.0.1

* 28/09/20
* [BUGFIX] #276 Correct `sqrt` initial estimate.
* Update *.travis.yml*, *LICENCE.md* and *README.md*.

#### 9.0.0

* 27/05/2019
* For compatibility with legacy browsers, remove `Symbol` references.

#### 8.1.1

* 24/02/2019
* [BUGFIX] #222 Restore missing `var` to `export BigNumber`.
* Allow any key in BigNumber.Instance in *bignumber.d.ts*.

#### 8.1.0

* 23/02/2019
* [NEW FEATURE] #220 Create a BigNumber using `{s, e, c}`.
* [NEW FEATURE] `isBigNumber`: if `BigNumber.DEBUG` is `true`, also check that the BigNumber instance is well-formed.
* Remove `instanceof` checks; just use `_isBigNumber` to identify a BigNumber instance.
* Add `_isBigNumber` to prototype in *bignumber.mjs*.
* Add tests for BigNumber creation from object.
* Update *API.html*.

#### 8.0.2

* 13/01/2019
* #209 `toPrecision` without argument should follow `toString`.
* Improve *Use* section of *README*.
* Optimise `toString(10)`.
* Add verson number to API doc.

#### 8.0.1

* 01/11/2018
* Rest parameter must be array type in *bignumber.d.ts*.

#### 8.0.0

* 01/11/2018
* [NEW FEATURE] Add `BigNumber.sum` method.
* [NEW FEATURE]`toFormat`: add `prefix` and `suffix` options.
* [NEW FEATURE] #178 Pass custom formatting to `toFormat`.
* [BREAKING CHANGE] #184 `toFraction`: return array of BigNumbers not strings.
* [NEW FEATURE] #185 Enable overwrite of `valueOf` to prevent accidental addition to string.
* #183 Add Node.js `crypto` requirement to documentation.
* [BREAKING CHANGE] #198 Disallow signs and whitespace in custom alphabet.
* [NEW FEATURE] #188 Implement `util.inspect.custom` for Node.js REPL.
* #170 Make `isBigNumber` a type guard in *bignumber.d.ts*.
* [BREAKING CHANGE] `BigNumber.min` and `BigNumber.max`: don't accept an array.
* Update *.travis.yml*.
* Remove *bower.json*.

#### 7.2.1

* 24/05/2018
* Add `browser` field to *package.json*.

#### 7.2.0

* 22/05/2018
* #166 Correct *.mjs* file. Remove extension from `main` field in *package.json*.

#### 7.1.0

* 18/05/2018
* Add `module` field to *package.json* for *bignumber.mjs*.

#### 7.0.2

* 17/05/2018
* #165 Bugfix: upper-case letters for bases 11-36 in a custom alphabet.
* Add note to *README* regarding creating BigNumbers from Number values.

#### 7.0.1

* 26/04/2018
* #158 Fix global object variable name typo.

#### 7.0.0

* 26/04/2018
* #143 Remove global BigNumber from typings.
* #144 Enable compatibility with `Object.freeze(Object.prototype)`.
* #148 #123 #11 Only throw on a number primitive with more than 15 significant digits if `BigNumber.DEBUG` is `true`.
* Only throw on an invalid BigNumber value if `BigNumber.DEBUG` is `true`. Return BigNumber `NaN` instead.
* #154 `exponentiatedBy`: allow BigNumber exponent.
* #156 Prevent Content Security Policy *unsafe-eval* issue.
* `toFraction`: allow `Infinity` maximum denominator.
* Comment-out some excess tests to reduce test time.
* Amend indentation and other spacing.

#### 6.0.0

* 26/01/2018
* #137 Implement `APLHABET` configuration option.
* Remove `ERRORS` configuration option.
* Remove `toDigits` method; extend `precision` method accordingly.
* Remove s`round` method; extend `decimalPlaces` method accordingly.
* Remove methods: `ceil`, `floor`, and `truncated`.
* Remove method aliases: `add`, `cmp`, `isInt`, `isNeg`, `trunc`, `mul`, `neg` and `sub`.
* Rename methods: `shift` to `shiftedBy`, `another` to `clone`, `toPower` to `exponentiatedBy`, and `equals` to `isEqualTo`.
* Rename methods: add `is` prefix to `greaterThan`, `greaterThanOrEqualTo`, `lessThan` and `lessThanOrEqualTo`.
* Add methods: `multipliedBy`, `isBigNumber`, `isPositive`, `integerValue`, `maximum` and `minimum`.
* Refactor test suite.
* Add *CHANGELOG.md*.
* Rewrite *bignumber.d.ts*.
* Redo API image.

#### 5.0.0

* 27/11/2017
* #81 Don't throw on constructor call without `new`.

#### 4.1.0

* 26/09/2017
* Remove node 0.6 from *.travis.yml*.
* Add *bignumber.mjs*.

#### 4.0.4

* 03/09/2017
* Add missing aliases to *bignumber.d.ts*.

#### 4.0.3

* 30/08/2017
* Add types: *bignumber.d.ts*.

#### 4.0.2

* 03/05/2017
* #120 Workaround Safari/Webkit bug.

#### 4.0.1

* 05/04/2017
* #121 BigNumber.default to BigNumber['default'].

#### 4.0.0

* 09/01/2017
* Replace BigNumber.isBigNumber method with isBigNumber prototype property.

#### 3.1.2

* 08/01/2017
* Minor documentation edit.

#### 3.1.1

* 08/01/2017
* Uncomment `isBigNumber` tests.
* Ignore dot files.

#### 3.1.0

* 08/01/2017
* Add `isBigNumber` method.

#### 3.0.2

* 08/01/2017
* Bugfix: Possible incorrect value of `ERRORS` after a `BigNumber.another` call (due to `parseNumeric` declaration in outer scope).

#### 3.0.1

* 23/11/2016
* Apply fix for old ipads with `%` issue, see #57 and #102.
* Correct error message.

#### 3.0.0

* 09/11/2016
* Remove `require('crypto')` - leave it to the user.
* Add `BigNumber.set` as `BigNumber.config` alias.
* Default `POW_PRECISION` to `0`.

#### 2.4.0

* 14/07/2016
* #97 Add exports to support ES6 imports.

#### 2.3.0

* 07/03/2016
* #86 Add modulus parameter to `toPower`.

#### 2.2.0

* 03/03/2016
* #91 Permit larger JS integers.

#### 2.1.4

* 15/12/2015
* Correct UMD.

#### 2.1.3

* 13/12/2015
* Refactor re global object and crypto availability when bundling.

#### 2.1.2

* 10/12/2015
* Bugfix: `window.crypto` not assigned to `crypto`.

#### 2.1.1

* 09/12/2015
* Prevent code bundler from adding `crypto` shim.

#### 2.1.0

* 26/10/2015
* For `valueOf` and `toJSON`, include the minus sign with negative zero.

#### 2.0.8

* 2/10/2015
* Internal round function bugfix.

#### 2.0.6

* 31/03/2015
* Add bower.json. Tweak division after in-depth review.

#### 2.0.5

* 25/03/2015
* Amend README. Remove bitcoin address.

#### 2.0.4

* 25/03/2015
* Critical bugfix #58: division.

#### 2.0.3

* 18/02/2015
* Amend README. Add source map.

#### 2.0.2

* 18/02/2015
* Correct links.

#### 2.0.1

* 18/02/2015
* Add `max`, `min`, `precision`, `random`, `shiftedBy`, `toDigits` and `truncated` methods.
* Add the short-forms: `add`, `mul`, `sd`, `sub` and `trunc`.
* Add an `another` method to enable multiple independent constructors to be created.
* Add support for the base 2, 8 and 16 prefixes `0b`, `0o` and `0x`.
* Enable a rounding mode to be specified as a second parameter to `toExponential`, `toFixed`, `toFormat` and `toPrecision`.
* Add a `CRYPTO` configuration property so cryptographically-secure pseudo-random number generation can be specified.
* Add a `MODULO_MODE` configuration property to enable the rounding mode used by the `modulo` operation to be specified.
* Add a `POW_PRECISION` configuration property to enable the number of significant digits calculated by the power operation to be limited.
* Improve code quality.
* Improve documentation.

#### 2.0.0

* 29/12/2014
* Add `dividedToIntegerBy`, `isInteger` and `toFormat` methods.
* Remove the following short-forms: `isF`, `isZ`, `toE`, `toF`, `toFr`, `toN`, `toP`, `toS`.
* Store a BigNumber's coefficient in base 1e14, rather than base 10.
* Add fast path for integers to BigNumber constructor.
* Incorporate the library into the online documentation.

#### 1.5.0

* 13/11/2014
* Add `toJSON` and `decimalPlaces` methods.

#### 1.4.1

* 08/06/2014
* Amend README.

#### 1.4.0

* 08/05/2014
* Add `toNumber`.

#### 1.3.0

* 08/11/2013
* Ensure correct rounding of `sqrt` in all, rather than almost all, cases.
* Maximum radix to 64.

#### 1.2.1

* 17/10/2013
* Sign of zero when x < 0 and x + (-x) = 0.

#### 1.2.0

* 19/9/2013
* Throw Error objects for stack.

#### 1.1.1

* 22/8/2013
* Show original value in constructor error message.

#### 1.1.0

* 1/8/2013
* Allow numbers with trailing radix point.

#### 1.0.1

* Bugfix: error messages with incorrect method name

#### 1.0.0

* 8/11/2012
* Initial release
