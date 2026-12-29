/*
 * Compare the results of bignumber.js with exact calculations that use BigInt, for random values.
 *
 *   node exactTest
 *   node exactTest div sqrt -n 100000
 *   node exactTest --range
 *   node exactTest --file ../../dist/bignumber.mjs
 *   node exactTest --help
 *
 * Adapted from the program of the same name in decimal.js. None of the code here is based on that of bignumber.js.
 *
 * Many of the arguments are chosen so that the result is at a rounding boundary or very close to one, and have long
 * runs of zeros or nines, or digits with long gaps between them, as that is where mistakes are most likely.
 *
 * The sign of a BigNumber that is zero is not checked.
 */

var fs = require('fs'),
  path = require('path'),
  url = require('url'),
  util = require('util'),
  vm = require('vm'),

  // The settings that a test may change.
  DEFAULTS = {
    DECIMAL_PLACES: 20,
    ROUNDING_MODE: 4,
    MODULO_MODE: 1,
    RANGE: 1e7
  },

  // The number of tests run at a time, and the time allowed for them in milliseconds.
  BATCH_SIZE = 200,
  TIMEOUT = 10000,

  FORMAT = {
    prefix: '',
    negativeSign: '-',
    positiveSign: '',
    groupSeparator: ',',
    groupSize: 3,
    secondaryGroupSize: 0,
    decimalSeparator: '.',
    fractionGroupSeparator: '',
    fractionGroupSize: 0,
    suffix: ''
  },

  powersOfTen = [1n],
  seed;


// ---------------------------------------- Random numbers ---------------------------------------- //


// Return a pseudo-random number in the range [0, 1). This is the mulberry32 generator.
function random() {
  var t = seed = seed + 0x6d2b79f5 | 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

// Return a random integer from `min` to `max` inclusive.
function randomInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function chance(probability) {
  return random() < probability;
}

function pick(values) {
  return values[randomInt(0, values.length - 1)];
}

function shuffle(values) {
  var i, j, t;
  for (i = values.length; i > 1;) {
    j = randomInt(0, --i);
    t = values[i];
    values[i] = values[j];
    values[j] = t;
  }
  return values;
}


// ----------------------------------------- Exact values ----------------------------------------- //


// An exact value is an object, { m, e }, that represents m * 10^e, where m is a BigInt.
function exact(m, e) {
  return { m: BigInt(m), e: e || 0 };
}

function tenTo(n) {
  if (n > 5000) return 10n ** BigInt(n);
  while (powersOfTen.length <= n) powersOfTen.push(powersOfTen[powersOfTen.length - 1] * 10n);
  return powersOfTen[n];
}

function absBigInt(m) {
  return m < 0n ? -m : m;
}

function countDigits(m) {
  return absBigInt(m).toString().length;
}

// Return the exponent of the first digit of a non-zero value.
function exponentOf(x) {
  return x.e + countDigits(x.m) - 1;
}

function abs(x) {
  return exact(absBigInt(x.m), x.e);
}

function negate(x) {
  return exact(-x.m, x.e);
}

// Return two integers and an exponent that represent x and y.
function align(x, y) {
  var e = Math.min(x.e, y.e);
  return [x.m * tenTo(x.e - e), y.m * tenTo(y.e - e), e];
}

function add(x, y) {
  var t = align(x, y);
  return exact(t[0] + t[1], t[2]);
}

function subtract(x, y) {
  return add(x, negate(y));
}

function multiply(x, y) {
  return exact(x.m * y.m, x.e + y.e);
}

function compare(x, y) {
  var t = align(x, y);
  return t[0] > t[1] ? 1 : t[0] < t[1] ? -1 : 0;
}

function power(x, n) {
  return exact(x.m ** BigInt(n), x.e * n);
}

// Return `x` in exponential notation.
function toText(x) {
  var digits, e;
  if (!x.m) return '0e+0';
  digits = absBigInt(x.m).toString();
  e = x.e + digits.length - 1;
  digits = digits.replace(/0+$/, '');
  return (x.m < 0n ? '-' : '') + digits[0] + (digits.length > 1 ? '.' + digits.slice(1) : '') +
    (e < 0 ? 'e' : 'e+') + e;
}


// ------------------------------------------- Rounding ------------------------------------------- //


// Return the integer that is n / d rounded using rounding mode `rm`.
function divideToInteger(n, d, rm) {
  var isUp,
    isNegative = n < 0n != d < 0n,
    a = absBigInt(n),
    b = absBigInt(d),
    q = a / b,
    r = a % b,

    // Above, equal to, or below zero if the remainder is more than, equal to, or less than a half.
    half = 2n * r - b;

  if (rm < 4) isUp = r && (rm == 0 || rm == (isNegative ? 3 : 2));
  else if (half) isUp = half > 0n;
  else isUp = rm == 4 || rm == 6 && q % 2n || rm == (isNegative ? 8 : 7);

  if (isUp) q++;
  return isNegative ? -q : q;
}

// Return n / d * 10^e rounded to `sd` significant digits.
function roundRatio(n, d, e, sd, rm) {
  var a = absBigInt(n),
    b = absBigInt(d),
    k = countDigits(a) - countDigits(b);

  if (!n) return exact(0);

  // Set k to the exponent of the first digit of n / d, then to that of the power of ten that gives `sd` digits.
  if (k < 0 ? a * tenTo(-k) < b : a < b * tenTo(k)) k--;
  k = sd - 1 - k;
  return exact(k < 0 ? divideToInteger(n, d * tenTo(-k), rm) : divideToInteger(n * tenTo(k), d, rm), e - k);
}

function roundTo(x, sd, rm) {
  return roundRatio(x.m, 1n, x.e, sd, rm);
}

// Round to `dp` decimal places, which may be negative.
function roundToPlaces(x, dp, rm) {
  var k = -x.e - dp;
  return k > 0 ? exact(divideToInteger(x.m, tenTo(k), rm), -dp) : x;
}

// Return the integer part of the nth root of the integer `m`.
function integerRoot(m, n) {
  var next, r;
  if (m < 2n) return m;
  r = 1n << BigInt(Math.ceil(m.toString(2).length / n));
  n = BigInt(n);
  for (;;) {
    next = ((n - 1n) * r + m / r ** (n - 1n)) / n;
    if (next >= r) return r;
    r = next;
  }
}


// ---------------------------------------- Random values ----------------------------------------- //


// Return from 1 to `max` digits, of which the first isn't 0. There are often runs of the same digit, and the number of
// digits is often near a multiple of 14, as that is how many are in each element of the coefficient of a BigNumber.
function randomDigits(max) {
  var digits = '' + randomInt(1, 9),
    hasRuns = chance(0.6),
    count = chance(0.3) ? 14 * randomInt(1, Math.ceil(max / 14)) + randomInt(-1, 1) : randomInt(1, max);

  while (digits.length < count) {
    if (hasRuns) digits += pick(['0', '9', '5', '4', '1', '' + randomInt(0, 9)]).repeat(randomInt(1, pick([4, 4, 20])));
    else digits += randomInt(0, 9);
  }
  return digits.slice(0, Math.min(count, max));
}

function randomSign(x) {
  return chance(0.5) ? negate(x) : x;
}

// Return the positive value d.ddd * 10^e.
function fromDigits(digits, e) {
  return exact(digits, e - digits.length + 1);
}

// Return the sum of from one to four multiples of powers of ten, with gaps of up to `maxGap` digits between them.
function sparseValue(maxGap) {
  var i,
    e = randomInt(-20, 20),
    x = exact(randomInt(1, 9), e);
  for (i = randomInt(0, 3); i--;) x = add(x, randomSign(exact(randomInt(1, 99), e -= randomInt(1, maxGap))));
  return x.m > 0n ? x : sparseValue(maxGap);
}

// Return a positive value.
function randomValue(maxDigits, maxExponent) {
  if (!maxDigits && chance(0.15)) return sparseValue(60);
  maxExponent = maxExponent || pick([3, 10, 30, 80, 250]);
  return fromDigits(randomDigits(maxDigits || 50), randomInt(-maxExponent, maxExponent));
}

// Return a value that is smaller than 10^e, usually by a lot. It may be negative.
function tinyValue(e) {
  return randomSign(fromDigits(randomDigits(3), e - pick([1, 2, 7, 8, 14, 20, 60, 100, 200]) - randomInt(0, 8)));
}

// Return a positive value with a first digit of exponent `e` that, for a precision of `p`, is exactly representable or
// is half way between values that are.
function boundary(p, e) {
  var digits = chance(0.1) ? '9'.repeat(p) : randomDigits(p);
  if (chance(0.6)) digits = digits.padEnd(p, randomInt(0, 9)) + '5';
  return fromDigits(digits, e == null ? randomInt(-20, 20) : e);
}

// Return a positive value that is at such a boundary, or very close to one.
function nearBoundary(p, e) {
  var x = boundary(p, e);
  return chance(0.4) ? x : add(x, tinyValue(exponentOf(x) - p));
}

// Return a random number of decimal places. Half are negative.
function randomPlaces() {
  return chance(0.5) ? -randomInt(1, pick([3, 9, 30])) : randomInt(0, pick([3, 9, 40]));
}

// Return a value that is at, or very close to, a boundary when rounding to `dp` decimal places. It may be zero, or much
// smaller than the least non-zero value with that many places, or be rounded up to a value with more digits.
function nearPlace(dp) {
  var x = exact(pick([0, 0, 1, randomInt(1, 2000), randomDigits(20), tenTo(randomInt(1, 12)) - 1n]), -dp);
  if (chance(0.6)) x = add(x, exact(5, -dp - 1));
  if (chance(0.6)) x = add(x, tinyValue(-dp));
  return randomSign(x);
}

// Return `count` or more values whose sum is at, or very close to, a boundary.
function randomTerms(p, count) {
  var i,
    rest = randomSign(nearBoundary(p)),
    e = exponentOf(rest),
    terms = [];

  for (i = 1; i < count; i++) {
    terms.push(chance(0.4) ? tinyValue(e - p) : randomSign(randomValue(40, 20)));
    rest = subtract(rest, terms[i - 1]);
  }
  terms.push(rest);
  if (chance(0.3)) for (i = randomInt(1, 5); i--;) terms.push(tinyValue(e - p));
  return shuffle(terms);
}


// ------------------------------------------- Strings -------------------------------------------- //


// Return the digits of abs(x) in fixed-point notation, with `dp` decimal places. It must not have more than that.
function toFixedText(x, dp) {
  var digits;
  dp = Math.max(dp, 0);
  digits = (absBigInt(x.m) * tenTo(Math.max(0, x.e + dp)) / tenTo(Math.max(0, -x.e - dp))).toString();
  if (!dp) return digits;
  digits = digits.padStart(dp + 1, '0');
  return digits.slice(0, -dp) + '.' + digits.slice(-dp);
}

// Return abs(x) in exponential notation with `sd` significant digits. It must not have more than that.
function toExponentialText(x, sd) {
  var digits = absBigInt(x.m).toString(),
    e = exponentOf(x);
  digits = digits.slice(0, sd).padEnd(sd, '0');
  return digits[0] + (sd > 1 ? '.' + digits.slice(1) : '') + (e < 0 ? 'e' : 'e+') + e;
}

// Return the least number of decimal places that x can be written with.
function countPlaces(x) {
  return x.m ? Math.max(0, -x.e - /0*$/.exec(x.m.toString())[0].length) : 0;
}

// Return `x` in fixed-point notation, formatted as documented for `toFormat`.
// `x` may be 'NaN', 'Infinity', '-Infinity' or '-0', and `dp` may be undefined, null, an integer or an array.
function toFormatText(x, dp, rm, format) {
  var groups, max, min, places, size, text,
    sign = format.positiveSign,
    wholeSize = format.groupSize;

  if (x == 'NaN') return format.prefix + x + format.suffix;
  if (x == '-0') {
    x = exact(0);
    sign = '';
  } else if (x == '-Infinity' || x.m < 0n) sign = format.negativeSign;
  if (/Inf/.test(x)) return format.prefix + sign + 'Infinity' + format.suffix;

  if (Array.isArray(dp)) {
    min = dp[0] == null ? 0 : dp[0];
    max = dp[1] == null ? Infinity : dp[1];

    // Round to `max` decimal places, then use only as many as are needed, but at least `min`.
    if (max < Infinity) x = roundToPlaces(x, max, rm);
    places = Math.min(Math.max(countPlaces(x), min), max);
  } else {
    places = dp == null ? countPlaces(x) : dp;
  }

  text = toFixedText(roundToPlaces(x, places, rm), places).split('.');

  // Take the groups of integer digits from the right.
  if (wholeSize) {
    groups = [];
    for (size = wholeSize; text[0].length > size; size = format.secondaryGroupSize || wholeSize) {
      groups.unshift(text[0].slice(-size));
      text[0] = text[0].slice(0, -size);
    }
    groups.unshift(text[0]);
    text[0] = groups.join(format.groupSeparator);
  }

  // Take the groups of fraction digits from the left.
  if (text[1] && format.fractionGroupSize) {
    text[1] = text[1].match(RegExp('.{1,' + format.fractionGroupSize + '}', 'g')).join(format.fractionGroupSeparator);
  }

  return format.prefix + sign + text.join(format.decimalSeparator) + format.suffix;
}

// Return some of the properties of a format, a few of which are undefined.
function randomFormat() {
  var format = {},
    values = {
      prefix: ['', '$', '-', 'Total: '],
      negativeSign: ['-', '(', '', '\u2212', '-$'],
      positiveSign: ['', '+', '$'],
      groupSeparator: [',', '.', ' ', '', '$&', '--'],
      groupSize: [0, 1, 2, 3, 4, 7, 40, 1e9],
      secondaryGroupSize: [0, 1, 2, 3, 5, 40, 1e9],
      decimalSeparator: ['.', ',', '', '$1', ' . '],
      fractionGroupSeparator: [' ', '', ',', '$$'],
      fractionGroupSize: [0, 1, 2, 3, 5, 40, 1e9],
      suffix: ['', ')', '%', ' USD']
    },
    probability = pick([0, 0.2, 0.5, 1]);

  Object.keys(values).forEach(function (name) {
    if (chance(probability)) format[name] = chance(0.05) ? undefined : pick(values[name]);
  });
  return format;
}

// Return a format with the properties of `format`, and with the defaults for any that are missing or undefined.
function mergeFormat(format) {
  var merged = Object.assign({}, FORMAT);
  Object.keys(format).forEach(function (name) {
    if (format[name] !== undefined) merged[name] = format[name];
  });
  return merged;
}

// Return the code for a value.
function toCode(value) {
  return util.inspect(value, { breakLength: Infinity, maxArrayLength: null, maxStringLength: null });
}


// ------------------------------------------- Fractions ------------------------------------------ //


// Return the numerator and denominator of the least possible difference between n / d and a fraction whose denominator
// is not above `maxD`. The nearest is a convergent of the continued fraction of n / d, or the last semiconvergent.
function leastDifference(n, d, maxD) {
  var k, q, t, x, y,
    p0 = 0n, q0 = 1n, p1 = 1n, q1 = 0n,
    a = n,
    b = d;

  function difference(p, q) {
    return [absBigInt(p * d - n * q), q * d];
  }

  while (b) {
    k = a / b;
    q = k * q1 + q0;
    if (q > maxD) break;
    t = k * p1 + p0;
    p0 = p1;
    q0 = q1;
    p1 = t;
    q1 = q;
    t = a % b;
    a = b;
    b = t;
  }
  if (!b) return [0n, 1n];

  k = (maxD - q0) / q1;
  x = difference(p1, q1);
  y = difference(k * p1 + p0, k * q1 + q0);
  return y[0] * x[1] < x[0] * y[1] ? y : x;
}

function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}


// ------------------------------------------ Operations ------------------------------------------ //


// Return n / d * 10^e rounded to `dp` decimal places.
function ratioToPlaces(n, d, e, dp, rm) {
  var k = e + dp;
  return exact(k < 0 ? divideToInteger(n, d * tenTo(-k), rm) : divideToInteger(n * tenTo(k), d, rm), -dp);
}

// Return the square root of `x` rounded to `dp` decimal places.
function squareRoot(x, dp, rm) {
  var k = x.e + 2 * (dp + 2),
    n = x.m * tenTo(Math.max(0, k)),
    d = tenTo(Math.max(0, -k)),
    r = integerRoot(n / d, 2);

  // The last digit represents any that follow.
  return roundToPlaces(exact(r * 10n + (r * r * d == n ? 0n : 1n), -dp - 3), dp, rm);
}

// Return the remainder of the integers n / d.
function remainder(n, d, mode) {
  var q = mode == 9 ? divideToInteger(n, absBigInt(d), 3) * (d < 0n ? -1n : 1n) : divideToInteger(n, d, mode);
  return n - q * d;
}

function signOf(x) {
  return x.m < 0n ? '-' : '';
}

// Return two values whose sum is often at, or very close to, a boundary.
function randomPair(p) {
  return chance(0.7) ? randomTerms(p, 2).slice(0, 2) : [randomSign(randomValue()), randomSign(randomValue())];
}

// Return a test of `toString` with a base.
function testToString(base, dp, rm) {
  var digits, n,
    x = randomSign(randomValue(25, 12));

  // Values with few digits, some of which are half way between those representable with `dp` places.
  if (chance(0.6)) {
    x = exact(pick([5, 25, 75, 125, 375, 1, randomInt(0, 1e9)]), -pick([1, 2, 3, 9]));
    x = randomSign(add(x, exact(randomInt(0, 5000))));
  }

  n = divideToInteger(x.m * tenTo(Math.max(0, x.e)) * BigInt(base) ** BigInt(dp), tenTo(Math.max(0, -x.e)), rm);
  digits = absBigInt(n).toString(base);
  if (dp) {
    digits = digits.padStart(dp + 1, '0');
    digits = (digits.slice(0, -dp) + '.' + digits.slice(-dp)).replace(/\.?0+$/, '');
  }

  // Ignore the sign of zero.
  return { args: [x], code: 'x.toString(' + base + ').replace(/^-0$/, "0")', expected: (n < 0n ? '-' : '') + digits };
}


// Each function returns a test, for a precision of `p` digits, `dp` decimal places and rounding mode `rm`:
//   args       the exact values for which x and y in the code are BigNumbers, and `args` is an array of them all
//   code       the code to run
//   expected   the result, either an exact value or, if the code doesn't return a BigNumber, a string
//   check      instead of `expected`, a function that returns whether the result, a string, is correct
//   settings   any settings other than DECIMAL_PLACES and ROUNDING_MODE

var OPERATIONS = {

  plus: function (p) {
    var args = randomPair(p);
    return { args: args, code: 'x.plus(y)', expected: add(args[0], args[1]) };
  },

  minus: function (p) {
    var args = randomPair(p);
    args[1] = negate(args[1]);
    return { args: args, code: 'x.minus(y)', expected: subtract(args[0], args[1]) };
  },

  times: function () {
    var args = [randomSign(randomValue()), randomSign(randomValue())];
    return { args: args, code: 'x.times(y)', expected: multiply(args[0], args[1]) };
  },

  div: function (p, dp, rm) {
    var y = randomSign(randomValue(30)),
      x = randomSign(chance(0.7) ? multiply(nearPlace(dp), y) : randomValue());
    return { args: [x, y], code: 'x.div(y)', expected: ratioToPlaces(x.m, y.m, x.e - y.e, dp, rm) };
  },

  idiv: function (p) {
    var y = randomSign(randomValue()),
      x = randomSign(chance(0.7) ? multiply(nearBoundary(p, randomInt(-3, 60)), y) : randomValue()),
      t = align(x, y);
    return { args: [x, y], code: 'x.idiv(y)', expected: exact(divideToInteger(t[0], t[1], 1)) };
  },

  mod: function () {
    var t, x,
      mode = randomInt(0, 9),
      y = randomValue();

    if (chance(0.3)) {
      x = randomValue();
    } else {

      // The quotient is near an integer, or an integer plus a half.
      x = multiply(y, exact(pick([0, 1, 2, 3, randomInt(0, 1e9)]), pick([0, 0, 5, 40, 200])));
      if (chance(0.5)) x = add(x, multiply(y, exact(5, -1)));
      if (chance(0.7)) x = add(x, tinyValue(exponentOf(y)));
    }
    x = randomSign(x);
    y = randomSign(y);
    t = align(x, y);
    return {
      args: [x, y],
      code: 'x.mod(y)',
      settings: { MODULO_MODE: mode },
      expected: exact(remainder(t[0], t[1], mode), t[2])
    };
  },

  sum: function (p) {
    var args = randomTerms(p, randomInt(1, chance(0.1) ? 40 : 6));
    return { args: args, code: 'BigNumber.sum.apply(null, args)', expected: args.reduce(add) };
  },

  sqrt: function (p, dp, rm) {
    var x = chance(0.6) ? power(nearPlace(dp), 2) : randomValue();
    if (chance(0.3)) x = abs(add(x, tinyValue(-2 * dp)));
    return { args: [x], code: 'x.sqrt()', expected: squareRoot(x, dp, rm) };
  },

  // For integer powers only.
  pow: function (p, dp, rm) {
    var n = randomInt(0, 9),
      x = randomSign(randomValue(20, 10)),
      y = power(x, n);
    if (chance(0.6)) return { args: [x], code: 'x.pow(' + n + ')', expected: y };
    return { args: [x], code: 'x.pow(-' + n + ')', expected: n ? ratioToPlaces(1n, y.m, -y.e, dp, rm) : y };
  },

  // With a modulus.
  powmod: function () {
    var n = randomInt(1, 40),
      mode = randomInt(0, 9),
      x = exact(randomInt(-1e6, 1e6)),
      m = randomSign(exact(randomInt(1, pick([100, 1e5]))));
    return {
      args: [x, m],
      code: 'x.pow(' + n + ', y)',
      settings: { MODULO_MODE: mode },
      expected: exact(remainder(x.m ** BigInt(n), m.m, mode))
    };
  },

  dp: function (p, dp, rm) {
    var x;
    dp = randomPlaces();
    x = chance(0.7) ? nearPlace(dp) : randomSign(randomValue());
    return { args: [x], code: 'x.dp(' + dp + ', ' + rm + ')', expected: roundToPlaces(x, dp, rm) };
  },

  sd: function (p, dp, rm) {
    var x = randomSign(chance(0.7) ? nearBoundary(p) : randomValue());
    return { args: [x], code: 'x.sd(' + p + ', ' + rm + ')', expected: roundTo(x, p, rm) };
  },

  integerValue: function (p, dp, rm) {
    var x = chance(0.7) ? nearPlace(0) : randomSign(randomValue());
    return { args: [x], code: 'x.integerValue(' + rm + ')', expected: roundToPlaces(x, 0, rm) };
  },

  shiftedBy: function () {
    var x = randomSign(randomValue()),
      n = randomInt(-60, 60);
    return { args: [x], code: 'x.shiftedBy(' + n + ')', expected: exact(x.m, x.e + n) };
  },

  compare: function () {
    var result,
      x = randomSign(randomValue()),
      y = chance(0.7) ? x : randomSign(randomValue());

    if (chance(0.7)) y = add(y, tinyValue(exponentOf(y)));
    result = compare(x, y);
    return {
      args: [x, y],
      code: '[x.comparedTo(y), x.eq(y), x.gt(y), x.gte(y), x.lt(y), x.lte(y), ' +
        'BigNumber.max(x, y).eq(x), BigNumber.min(x, y).eq(x)]',
      expected: [
        result, result == 0, result > 0, result >= 0, result < 0, result <= 0, result >= 0, result <= 0
      ].join()
    };
  },

  toBigInt: function (p, dp, rm) {
    var x = chance(0.6) ? nearPlace(0) : randomSign(randomValue()),
      rounded = roundToPlaces(x, 0, rm);
    return { args: [x], code: 'x.toBigInt()', expected: signOf(rounded) + toFixedText(rounded, 0) };
  },

  toFixed: function (p, dp, rm) {
    var x;
    dp = randomPlaces();
    x = chance(0.7) ? nearPlace(dp) : randomSign(randomValue());
    return {
      args: [x],
      code: 'x.toFixed(' + dp + ', ' + rm + ')',
      expected: signOf(x) + toFixedText(roundToPlaces(x, dp, rm), dp)
    };
  },

  toExponential: function (p, dp, rm) {
    var x = randomSign(chance(0.7) ? nearBoundary(randomInt(1, 30)) : randomValue());
    return {
      args: [x],
      code: 'x.toExponential(' + dp + ', ' + rm + ')',
      expected: signOf(x) + toExponentialText(roundTo(x, dp + 1, rm), dp + 1)
    };
  },

  toPrecision: function (p, dp, rm) {
    var x = randomSign(chance(0.7) ? nearBoundary(randomInt(1, 30)) : randomValue()),
      rounded = roundTo(x, p, rm),
      e = exponentOf(rounded);
    return {
      args: [x],
      code: 'x.toPrecision(' + p + ', ' + rm + ')',
      expected: signOf(x) + (e >= p || e <= -7 ? toExponentialText(rounded, p) : toFixedText(rounded, p - 1 - e))
    };
  },

  toFormat: function (p, dp, rm) {
    var x,
      options = randomFormat(),
      format = mergeFormat(options);

    dp = randomPlaces();
    x = chance(0.7) ? nearPlace(dp) : randomSign(randomValue(20));

    // The least and greatest number of decimal places, either of which can be omitted.
    if (dp >= 0 && chance(0.5)) {
      dp = pick([[Math.max(0, dp - randomInt(0, 20)), dp], [dp, dp + randomInt(0, 20)], [null, dp], [dp, null], [dp]]);
    }
    return {
      args: [x],
      code: 'x.toFormat(' + toCode(dp) + ', ' + rm + ', ' + toCode(options) + ')',
      expected: toFormatText(x, dp, rm, format)
    };
  },

  toFraction: function () {
    var x = randomSign(chance(0.4) ? sparseValue(30) : randomValue(20, 10)),
      maxD = chance(0.8) ? BigInt(randomDigits(25)) * tenTo(pick([0, 0, 10, 40])) : null,
      n = absBigInt(x.m) * tenTo(Math.max(0, x.e)),
      d = tenTo(Math.max(0, -x.e)),
      least = leastDifference(n, d, maxD || d);
    return {
      args: [x],
      code: 'x.toFraction(' + toCode(maxD || undefined) + ').map(function (x) { return x.toFixed(); })',
      expected: 'the nearest fraction in its lowest terms',

      // There can be two fractions that are equally near.
      check: function (result) {
        var parts = result.split(',').map(BigInt),
          a = absBigInt(parts[0]),
          b = parts[1];
        return b > 0n && b <= (maxD || d) && gcd(a, b) == 1n && (!a || parts[0] < 0n == x.m < 0n) &&
          absBigInt(a * d - n * b) * least[1] == least[0] * b * d;
      }
    };
  },

  toEvenBase: function (p, dp, rm) {
    return testToString(2 * randomInt(1, 18), dp, rm);
  },

  toOddBase: function (p, dp, rm) {
    return testToString(2 * randomInt(1, 17) + 1, dp, rm);
  },

  // From any base.
  fromBase: function (p, dp, rm) {
    var base = randomInt(2, 36),
      places = randomInt(0, 20),
      n = BigInt(randomDigits(25)),
      digits = n.toString(base).padStart(places + 1, '0');

    if (places) digits = digits.slice(0, -places) + '.' + digits.slice(-places);
    if (chance(0.5)) {
      n = -n;
      digits = '-' + digits;
    }
    return {
      args: [],
      code: 'new BigNumber(' + toCode(digits) + ', ' + base + ')',
      expected: ratioToPlaces(n, BigInt(base) ** BigInt(places), 0, dp, rm)
    };
  }
};


// -------------------------------------------- Running ------------------------------------------- //


// Return the text of the expected value, after applying any limit on the exponent.
function applyRange(x, range) {
  var e = x.m ? exponentOf(x) : 0;
  if (range && e > range) return signOf(x) + 'Infinity';
  return range && e < -range ? '0e+0' : toText(x);
}

// Call `fn`, and return false if it takes too long. A calculation that never ends can't be stopped in any other way.
// It is slow to start, so use it for many tests at a time.
function callWithTimeout(fn) {
  global.exactTestCall = fn;
  try {
    vm.runInThisContext('exactTestCall()', { timeout: TIMEOUT });
  } catch (e) {
    if (e.code != 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw e;
    return false;
  }
  return true;
}

// Return a random test, with a function, `run`, that returns null if the result is correct, or a description if not.
// If `useRange` is true, use a small RANGE, and return null if the test can't be used with it.
function createTest(BigNumber, operation, useRange) {
  var args, expected, settings,
    range = useRange ? randomInt(1, 30) : 0,
    p = randomInt(1, chance(0.5) ? 12 : 40),
    dp = randomInt(0, pick([3, 25])),
    rm = randomInt(0, 8),
    test = operation(p, dp, rm);

  if (range) {
    if (typeof test.expected == 'string') return null;
    if (test.args.some(function (x) { return x.m && Math.abs(exponentOf(x)) > range; })) return null;
  }

  args = test.args.map(toText);
  settings = Object.assign({ DECIMAL_PLACES: dp, ROUNDING_MODE: rm }, test.settings, range ? { RANGE: range } : {});
  expected = typeof test.expected == 'string' ? test.expected : applyRange(test.expected, range);

  function getState(values) {
    return values.map(function (x) { return x.s + ' ' + x.e + ' ' + x.c; }).join();
  }

  function describe(result) {
    return '  BigNumber.config(' + toCode(settings) + ')\n  args = ' + toCode(args) +
      '.map(function (x) { return new BigNumber(x); })\n  x = args[0], y = args[1]\n  ' + test.code +
      '\n    bignumber.js ' + result + '\n    expected     ' + expected;
  }

  function run() {
    var before, isCorrect, result, values;
    try {
      BigNumber.config(Object.assign({}, DEFAULTS, settings));
      values = args.map(function (x) { return new BigNumber(x); });
      before = getState(values);
      result = Function('BigNumber', 'args', 'x', 'y', 'return ' + test.code)(BigNumber, values, values[0], values[1]);
      result = result instanceof BigNumber ? result.toExponential().replace('-0e', '0e') : String(result);
      isCorrect = test.check ? test.check(result) : result === expected;
      if (getState(values) !== before) {
        isCorrect = false;
        result += ' and changed an argument';
      }
    } catch (e) {
      result = 'threw ' + e.message;
    }
    return isCorrect ? null : describe(result);
  }

  return { run: run, describe: describe };
}

function fail(message) {
  console.error('exactTest: ' + message);
  process.exit(1);
}

function parseOptions() {
  var options, parsed,
    definitions = {
      number: { type: 'string', short: 'n', default: '10000' },
      seed: { type: 'string', short: 's', default: '' + Math.floor(Math.random() * 1e6) },
      show: { type: 'string', default: '3' },
      range: { type: 'boolean', short: 'r' },
      file: { type: 'string', default: path.join(__dirname, '../../dist/bignumber.cjs') },
      help: { type: 'boolean', short: 'h' }
    };

  try {
    parsed = util.parseArgs({ options: definitions, allowPositionals: true });
  } catch (e) {
    fail(e.message);
  }
  options = parsed.values;

  if (options.help) {
    console.log('Usage: node exactTest [operation]... [options]\n\nThe operations are: ' +
      Object.keys(OPERATIONS).join(' ') + '\nIf no operation is given they are all tested.\n\nOptions:\n' +
      '  -n, --number  number of tests of each operation (10000)\n' +
      '  -s, --seed    repeat the tests of an earlier run that had the same operations and options\n' +
      '  -r, --range   use a small RANGE, for the operations that return a BigNumber\n' +
      '      --show    number of failures to show for each operation (3)\n' +
      '      --file    bignumber.cjs or bignumber.mjs (../../dist/bignumber.cjs)\n' +
      '  -h, --help    show this');
    process.exit(0);
  }

  options.operations = parsed.positionals.length ? parsed.positionals : Object.keys(OPERATIONS);
  options.operations.forEach(function (name) {
    if (!Object.hasOwn(OPERATIONS, name)) fail('unknown operation: ' + name);
  });
  ['number', 'seed', 'show'].forEach(function (name) {
    if (!/^\d+$/.test(options[name])) fail('invalid ' + name + ': ' + options[name]);
    options[name] = +options[name];
  });
  options.file = path.resolve(options.file);
  if (!fs.existsSync(options.file)) fail('file not found: ' + options.file);
  return options;
}

function main() {
  var options = parseOptions();

  import(url.pathToFileURL(options.file)).then(function (module) {
    var start = Date.now();

    seed = options.seed;
    console.log(path.basename(options.file) + ': ' + options.number + ' tests of each operation' +
      (options.range ? ' with a small RANGE' : '') + ', seed ' + seed);

    options.operations.forEach(function (name) {
      var test,
        count = 0,
        i = 0,
        isStopped = false,
        wrong = 0;

      function addFailure(text) {
        if (wrong++ < options.show) console.log(text);
      }

      function runBatch() {
        var failure;
        do {
          test = createTest(module.default, OPERATIONS[name], options.range);
          if (test) {
            count++;
            failure = test.run();
            if (failure) addFailure(failure);
          }
        } while (++i % BATCH_SIZE && i < options.number);
      }

      while (i < options.number && !isStopped) {
        if (!callWithTimeout(runBatch)) {

          // Stop, as any others that don't return would each take as long.
          isStopped = true;
          addFailure(test.describe('did not return'));
        }
      }

      if (wrong) process.exitCode = 1;
      if (count) {
        console.log(name.padEnd(13) + (count + '').padStart(10) + ' tests, ' + wrong + ' wrong' +
          (isStopped ? ', stopped early' : ''));
      }
    });

    console.log(Math.round((Date.now() - start) / 1e3) + ' seconds');
  });
}


main();
