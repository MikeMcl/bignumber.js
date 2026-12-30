"""
Compare the results of bignumber.js with those of Python, for random values.

This script starts Node.js to run bignumber.js, and several processes to make use of the processor's cores.
See README.md in this directory for what is required.

    python3 mpmathTest.py
    python3 mpmathTest.py exp ln powreal
    python3 mpmathTest.py div -n 1000000 -j 8
    python3 mpmathTest.py --range --file ../../dist/bignumber.mjs
    python3 mpmathTest.py --help

The expected results of exp, ln, and pow with a non-integer power are calculated by the mpmath library. The other
operations have an exact result, or one that is rounded from an exact fraction, so Python's Fraction is used for them.
None of the code here is based on that of bignumber.js.

Many of the arguments are chosen so that the result is at a rounding boundary or very close to one, and have long runs
of zeros or nines, or digits with long gaps between them, as that is where mistakes are most likely.
"""
import argparse
from concurrent.futures import ProcessPoolExecutor
from fractions import Fraction
import json
import math
import os
import random
import subprocess
import sys
import time

from mpmath import mp, __version__ as MPMATH_VERSION

HERE = os.path.dirname(os.path.abspath(__file__))

# The number of tests for which Node.js is started each time, and the time allowed for them in seconds.
BATCH = 1000
TIMEOUT = 60

# Some versions of Python limit the number of digits of an integer that is converted to a string.
if hasattr(sys, 'set_int_max_str_digits'):
    sys.set_int_max_str_digits(0)

FORMAT = {
    'prefix': '',
    'negativeSign': '-',
    'positiveSign': '',
    'groupSeparator': ',',
    'groupSize': 3,
    'secondaryGroupSize': 0,
    'decimalSeparator': '.',
    'fractionGroupSeparator': '',
    'fractionGroupSize': 0,
    'suffix': '',
}

# The program run by Node.js. Each line of its input is a JSON array of the settings, the arguments and the code of a
# test. It writes a line of JSON for each result, at once, so that a test that never returns can be identified. It also
# checks that the arguments and the settings are not changed.
NODE = '''
  var fs = require('fs'),
    defaults = { DECIMAL_PLACES: 20, ROUNDING_MODE: 4, MODULO_MODE: 1, POW_PRECISION: 0, RANGE: 1e7 };

  import(require('url').pathToFileURL(process.argv[1])).then(function (module) {
    var BigNumber = module.default;

    function getState(args) {
      return JSON.stringify([BigNumber.config(), args.map(function (x) { return [x.s, x.e, x.c]; })]);
    }

    function run(settings, args, code) {
      var before, result;
      try {
        BigNumber.config(Object.assign({}, defaults, settings));
        args = args.map(function (x) { return new BigNumber(x); });
        before = getState(args);
        result = Function('BigNumber', 'args', 'x', 'y', 'return ' + code)(BigNumber, args, args[0], args[1]);
        result = result instanceof BigNumber ? result.toExponential().replace('-0e', '0e') : String(result);
        return getState(args) === before ? result : result + ' and changed an argument or the settings';
      } catch (e) {
        return 'threw ' + e.message;
      }
    }

    fs.readFileSync(0, 'utf8').trim().split('\\n').forEach(function (line) {
      fs.writeSync(1, JSON.stringify(run.apply(null, JSON.parse(line))) + '\\n');
    });
  });
'''


# ------------------------------------------- Rounding ------------------------------------------- #


def exponent(x):
    """Return the exponent of the first digit of `x`, which is not zero."""
    n, d = abs(x.numerator), x.denominator
    e = len(str(n)) - len(str(d))
    return e if n * 10 ** max(0, -e) >= d * 10 ** max(0, e) else e - 1


def round_to_integer(x, rm):
    """Return `x` rounded to an integer using rounding mode `rm`."""
    q, r = divmod(abs(x), 1)
    if rm < 4:
        up = r and (rm == 0 or rm == (3 if x < 0 else 2))
    elif r != Fraction(1, 2):
        up = r > Fraction(1, 2)
    else:
        up = rm == 4 or rm == 6 and q % 2 or rm == (8 if x < 0 else 7)
    if up:
        q += 1
    return -q if x < 0 else q


def round_to_places(x, dp, rm):
    """Return `x` rounded to `dp` decimal places, which may be negative."""
    unit = Fraction(10) ** -dp
    return round_to_integer(x / unit, rm) * unit


def round_to_digits(x, sd, rm):
    """Return `x` rounded to `sd` significant digits."""
    return round_to_places(x, sd - 1 - exponent(x), rm) if x else x


def round_real(f, args, rounding):
    """
    Return `rounding(f(*args))`, using as many digits as it takes to be certain. `f` uses mpmath.

    If it is still not certain when there are many more digits than the arguments have, the value must be exact.
    """
    size = sum(len(str(abs(x.numerator))) + len(str(x.denominator)) for x in args)
    digits = 60
    while True:
        with mp.workdps(digits + size + 30):
            value = f(*(mp.mpf(x.numerator) / x.denominator for x in args))
            sign, mantissa, e, _ = value._mpf_
        value = Fraction(mantissa) * Fraction(2) ** e * (-1 if sign else 1)
        if not value:
            return rounding(value)
        error = abs(value) / 10 ** digits
        low, high = rounding(value - error), rounding(value + error)
        if low == high:
            return low
        if digits > 300 + 3 * size:
            return rounding(round_to_digits(value, digits - 10, 6))
        digits *= 2


# ------------------------------------------- Strings -------------------------------------------- #


def count_places(x):
    """Return the number of decimal places of `x`, whose denominator has no prime factors but 2 and 5."""
    d = x.denominator
    twos = (d & -d).bit_length() - 1
    d >>= twos
    fives = 0
    while d > 1:
        d //= 5
        fives += 1
    return max(twos, fives)


def to_fixed(x, dp):
    """Return `abs(x)` in fixed-point notation with `dp` decimal places. It must not have more than that."""
    dp = max(dp, 0)
    digits = str(int(abs(x) * 10 ** dp)).rjust(dp + 1, '0')
    return digits[:-dp] + '.' + digits[-dp:] if dp else digits


def to_exponential(x, sd=0):
    """Return `abs(x)` in exponential notation, with at least `sd` significant digits."""
    places = count_places(x)
    digits = str(int(abs(x) * 10 ** places))
    e = len(digits) - 1 - places if x else 0
    digits = (digits.rstrip('0') or '0').ljust(sd, '0')
    return '%s%se%+d' % (digits[0], '.' + digits[1:] if digits[1:] else '', e)


def sign_of(x):
    return '-' if x < 0 else ''


def to_text(x):
    return sign_of(x) + to_exponential(x)


def to_base(n, base):
    """Return the integer `n`, which is not negative, in `base`."""
    digits = ''
    while n:
        n, digit = divmod(n, base)
        digits = '0123456789abcdefghijklmnopqrstuvwxyz'[digit] + digits
    return digits or '0'


def to_format(x, dp, rm, options):
    """Return `x` formatted as documented for `toFormat`. `dp` may be None, an integer or a list."""
    options = {**FORMAT, **options}
    sign = options['negativeSign' if x < 0 else 'positiveSign']

    if isinstance(dp, list):
        least, most = (dp + [None])[:2]
        # Round to `most` decimal places, then use only as many as are needed, but at least `least`.
        if most is not None:
            x = round_to_places(x, most, rm)
        dp = max(count_places(x), least or 0)
    elif dp is None:
        dp = count_places(x)

    whole, _, fraction = to_fixed(round_to_places(x, dp, rm), dp).partition('.')

    # Take the groups of integer digits from the right.
    size = options['groupSize']
    if size:
        groups = []
        while len(whole) > size:
            groups.insert(0, whole[-size:])
            whole = whole[:-size]
            size = options['secondaryGroupSize'] or options['groupSize']
        whole = options['groupSeparator'].join([whole] + groups)

    # Take the groups of fraction digits from the left.
    size = options['fractionGroupSize']
    if size:
        fraction = options['fractionGroupSeparator'].join(
            fraction[i:i + size] for i in range(0, len(fraction), size))

    text = whole + options['decimalSeparator'] + fraction if fraction else whole
    return options['prefix'] + sign + text + options['suffix']


# ------------------------------------------ Operations ------------------------------------------ #


class Test:
    """
    settings   the settings, other than those that have their default value
    args       the exact values of `args` in the code, of which the first two are also x and y
    code       the JavaScript to run
    expected   the result: a Fraction if the code returns a BigNumber, otherwise a string
    check      instead of `expected`, a function that returns whether the result, a string, is correct
    """
    def __init__(self, args, code, expected, check=None, **settings):
        self.args, self.code, self.expected, self.check, self.settings = args, code, expected, check, settings


class Generator:
    """
    Each method whose name starts with `test_` returns a random test, for a precision of `p` digits, `dp` decimal places
    and rounding mode `rm`.
    """
    def __init__(self, seed):
        self.random = random.Random(seed)
        self.pick = self.random.choice
        self.integer = self.random.randint

    def chance(self, probability):
        return self.random.random() < probability

    # Random values.

    def digits(self, most):
        """
        Return from 1 to `most` digits, of which the first isn't 0. There are often runs of the same digit, and the
        number of digits is often near a multiple of 14, as that is how many are in each element of the coefficient of a
        BigNumber.
        """
        digits = str(self.integer(1, 9))
        runs = self.chance(0.6)
        count = self.integer(1, most)
        if self.chance(0.3):
            count = max(1, min(most, 14 * self.integer(1, -(-most // 14)) + self.integer(-1, 1)))
        while len(digits) < count:
            if runs:
                digits += self.pick('09541' + str(self.integer(0, 9))) * self.integer(1, self.pick([4, 4, 20]))
            else:
                digits += str(self.integer(0, 9))
        return digits[:count]

    def signed(self, x):
        return -x if self.chance(0.5) else x

    @staticmethod
    def from_digits(digits, e):
        """Return the positive value d.ddd * 10^e."""
        return int(digits) * Fraction(10) ** (e - len(digits) + 1)

    def sparse(self, gap):
        """Return the sum of up to four multiples of powers of ten, with gaps of up to `gap` digits between them."""
        while True:
            e = self.integer(-20, 20)
            x = self.integer(1, 9) * Fraction(10) ** e
            for _ in range(self.integer(0, 3)):
                e -= self.integer(1, gap)
                x += self.signed(self.integer(1, 99)) * Fraction(10) ** e
            if x > 0:
                return x

    def value(self, most_digits=0, most_e=0):
        """Return a positive value."""
        if not most_digits and self.chance(0.15):
            return self.sparse(60)
        most_e = most_e or self.pick([3, 10, 30, 80, 250])
        return self.from_digits(self.digits(most_digits or 50), self.integer(-most_e, most_e))

    def tiny(self, e):
        """Return a value that is smaller than 10^e, usually by a lot. It may be negative."""
        gap = self.pick([1, 2, 7, 8, 14, 20, 60, 100, 200]) + self.integer(0, 8)
        return self.signed(self.from_digits(self.digits(3), e - gap))

    def near_digits(self, p, e=None):
        """
        Return a positive value that is at, or very close to, a boundary when rounding to `p` significant digits.
        `e` is the exponent of its first digit.
        """
        digits = '9' * p if self.chance(0.1) else self.digits(p)
        if self.chance(0.6):
            digits = digits.ljust(p, str(self.integer(0, 9))) + '5'
        e = self.integer(-20, 20) if e is None else e
        x = self.from_digits(digits, e)
        return x if self.chance(0.4) else x + self.tiny(e - p)

    def places(self):
        """Return a random number of decimal places. Half are negative."""
        return -self.integer(1, self.pick([3, 9, 30])) if self.chance(0.5) else self.integer(0, self.pick([3, 9, 40]))

    def near_places(self, dp):
        """
        Return a value that is at, or very close to, a boundary when rounding to `dp` decimal places. It may be zero, or
        much smaller than the least non-zero value with that many places, or be rounded up to a value with more digits.
        """
        x = Fraction(self.pick([0, 0, 1, self.integer(1, 2000), int(self.digits(20)), 10 ** self.integer(1, 12) - 1]))
        if self.chance(0.6):
            x += Fraction(1, 2)
        if self.chance(0.6):
            x += self.tiny(0)
        return self.signed(x * Fraction(10) ** -dp)

    def terms(self, p, count):
        """Return `count` or more values whose sum is at, or very close to, a boundary."""
        rest = self.signed(self.near_digits(p))
        e = exponent(rest)
        terms = []
        for _ in range(count - 1):
            terms.append(self.tiny(e - p) if self.chance(0.4) else self.signed(self.value(40, 20)))
            rest -= terms[-1]
        terms.append(rest)
        if self.chance(0.3):
            terms += [self.tiny(e - p) for _ in range(self.integer(1, 5))]
        self.random.shuffle(terms)
        return terms

    def pair(self, p):
        """Return two values whose sum is often at, or very close to, a boundary."""
        return self.terms(p, 2)[:2] if self.chance(0.7) else [self.signed(self.value()), self.signed(self.value())]

    # Arithmetic.

    def test_plus(self, p, dp, rm):
        x, y = self.pair(p)
        return Test([x, y], 'x.plus(y)', x + y)

    def test_minus(self, p, dp, rm):
        x, y = self.pair(p)
        return Test([x, -y], 'x.minus(y)', x + y)

    def test_times(self, p, dp, rm):
        x, y = self.signed(self.value()), self.signed(self.value())
        return Test([x, y], 'x.times(y)', x * y)

    def test_div(self, p, dp, rm):
        y = self.signed(self.value(30))
        x = self.near_places(dp) * y if self.chance(0.7) else self.signed(self.value())
        return Test([x, y], 'x.div(y)', round_to_places(x / y, dp, rm))

    def test_idiv(self, p, dp, rm):
        y = self.signed(self.value())
        x = self.near_digits(p, self.integer(-3, 60)) * y if self.chance(0.7) else self.signed(self.value())
        return Test([x, y], 'x.idiv(y)', Fraction(round_to_integer(x / y, 1)))

    @staticmethod
    def remainder(x, y, mode):
        # Mode 9 is Euclidian division, for which the remainder is not negative.
        return x % abs(y) if mode == 9 else x - y * round_to_integer(x / y, mode)

    def test_mod(self, p, dp, rm):
        mode = self.integer(0, 9)
        y = self.value()
        if self.chance(0.3):
            x = self.value()
        else:
            # The quotient is near an integer, or an integer plus a half.
            x = y * self.pick([0, 1, 2, 3, self.integer(0, 10 ** 9)]) * 10 ** self.pick([0, 0, 5, 40, 200])
            if self.chance(0.5):
                x += y / 2
            if self.chance(0.7):
                x += self.tiny(exponent(y))
        x, y = self.signed(x), self.signed(y)
        return Test([x, y], 'x.mod(y)', self.remainder(x, y, mode), MODULO_MODE=mode)

    def test_sum(self, p, dp, rm):
        args = self.terms(p, self.integer(1, 40 if self.chance(0.1) else 6))
        return Test(args, 'BigNumber.sum.apply(null, args)', sum(args))

    def test_sqrt(self, p, dp, rm):
        x = self.near_places(dp) ** 2 if self.chance(0.6) else self.value()
        if self.chance(0.3):
            x = abs(x + self.tiny(-2 * dp))
        # The integer part of the root of x * 10^2k, and a last digit that represents any that follow.
        scaled = x * 100 ** (dp + 2)
        root = math.isqrt(int(scaled))
        root = Fraction(root * 10 + (root * root != scaled), 10 ** (dp + 3))
        return Test([x], 'x.sqrt()', round_to_places(root, dp, rm))

    def test_pow(self, p, dp, rm):
        """An integer power."""
        n = self.integer(0, 9)
        x = self.signed(self.value(20, 10))
        if self.chance(0.6):
            return Test([x], 'x.pow(%d)' % n, x ** n)
        return Test([x], 'x.pow(-%d)' % n, round_to_places(x ** -n, dp, rm))

    def test_powmod(self, p, dp, rm):
        """An integer power, with a modulus."""
        n = self.integer(1, 40)
        mode = self.integer(0, 9)
        x = Fraction(self.integer(-10 ** 6, 10 ** 6))
        m = Fraction(self.signed(self.integer(1, self.pick([100, 10 ** 5]))))
        return Test([x, m], 'x.pow(%d, y)' % n, self.remainder(x ** n, m, mode), MODULO_MODE=mode)

    # Functions whose results are calculated by mpmath.

    def real(self, code, f, args, p, dp, rm, can_limit=True):
        """
        Return a test of a function that rounds to DECIMAL_PLACES or, if it is not 0, to POW_PRECISION.
        """
        if can_limit and self.chance(0.3):
            return Test(args, code, round_real(f, args, lambda x: round_to_digits(x, p, rm)), POW_PRECISION=p)
        return Test(args, code, round_real(f, args, lambda x: round_to_places(x, dp, rm)))

    def shorten(self, value, most):
        """Return an mpmath `value` as a Fraction, rounded to from 1 to `most` significant digits."""
        sign, mantissa, e, _ = value._mpf_
        value = Fraction(mantissa) * Fraction(2) ** e * (-1 if sign else 1)
        return round_to_digits(value, self.integer(1, most), 4)

    def near_one(self):
        return 1 + self.tiny(0) / 10

    def test_exp(self, p, dp, rm):
        if self.chance(0.5):
            x = self.signed(self.value(40, self.pick([1, 2, 40])))
            if abs(x) > 1000:
                x /= 10 ** (exponent(x) - 1)
        else:
            # The logarithm of a value that is at, or close to, a boundary.
            y = abs(self.near_places(dp)) or Fraction(2)
            with mp.workdps(300):
                x = self.shorten(mp.log(mp.mpf(y.numerator) / y.denominator), dp + 60)
        return self.real('x.exp()', mp.exp, [x], p, dp, rm)

    def test_ln(self, p, dp, rm):
        if self.chance(0.3):
            x = self.near_one()
        elif self.chance(0.5):
            x = self.value()
        else:
            # The exponential of a value that is at, or close to, a boundary.
            y = self.near_places(dp)
            y = y if abs(y) < 200 else Fraction(3, 2)
            with mp.workdps(300):
                x = self.shorten(mp.exp(mp.mpf(y.numerator) / y.denominator), dp + 60)
        return self.real('x.ln()', mp.log, [x], p, dp, rm, False)

    def test_powreal(self, p, dp, rm):
        """A non-integer power."""
        if self.chance(0.4):
            # The result is exact, or is very close to being so.
            q = self.pick([2, 4, 5, 8, 10, 16, 20, 25])
            x = self.value(self.pick([2, 12]), 2) ** q
            y = self.signed(Fraction(self.integer(1, 12), q))
            if self.chance(0.4):
                x += self.tiny(exponent(x))
            if self.chance(0.2):
                y += self.tiny(-1)
        else:
            x = self.near_one() if self.chance(0.2) else self.value(self.pick([5, 30]), 10)
            y = self.signed(self.value(self.pick([3, 30]), self.pick([1, 30])))
        if y.denominator == 1:
            y += Fraction(1, 2)
        # Limit the number of digits of the integer part of the result.
        if x == 1 or abs(y) * abs(math.log10(x) if 1e-9 < abs(x - 1) else x - 1) > 300:
            y = Fraction(1, 2)
        return self.real('x.pow(y)', mp.power, [x, y], p, dp, rm)

    # Rounding and comparison.

    def test_dp(self, p, dp, rm):
        dp = self.places()
        x = self.near_places(dp) if self.chance(0.7) else self.signed(self.value())
        return Test([x], 'x.dp(%d, %d)' % (dp, rm), round_to_places(x, dp, rm))

    def test_sd(self, p, dp, rm):
        x = self.signed(self.near_digits(p) if self.chance(0.7) else self.value())
        return Test([x], 'x.sd(%d, %d)' % (p, rm), round_to_digits(x, p, rm))

    def test_integerValue(self, p, dp, rm):
        x = self.near_places(0) if self.chance(0.7) else self.signed(self.value())
        return Test([x], 'x.integerValue(%d)' % rm, Fraction(round_to_integer(x, rm)))

    def test_shiftedBy(self, p, dp, rm):
        x = self.signed(self.value())
        n = self.integer(-60, 60)
        return Test([x], 'x.shiftedBy(%d)' % n, x * Fraction(10) ** n)

    def test_compare(self, p, dp, rm):
        x = self.signed(self.value())
        y = x if self.chance(0.7) else self.signed(self.value())
        if self.chance(0.7):
            y += self.tiny(exponent(y))
        code = ('[x.comparedTo(y), x.eq(y), x.gt(y), x.gte(y), x.lt(y), x.lte(y), '
                'BigNumber.max(x, y).eq(x), BigNumber.min(x, y).eq(x)]')
        results = [x == y, x > y, x >= y, x < y, x <= y, x >= y, x <= y]
        return Test([x, y], code, ','.join([str((x > y) - (x < y))] + [json.dumps(r) for r in results]))

    # Conversion to other types.

    def test_toBigInt(self, p, dp, rm):
        x = self.near_places(0) if self.chance(0.6) else self.signed(self.value())
        return Test([x], 'x.toBigInt()', str(round_to_integer(x, rm)))

    def test_toFixed(self, p, dp, rm):
        dp = self.places()
        x = self.near_places(dp) if self.chance(0.7) else self.signed(self.value())
        return Test([x], 'x.toFixed(%d, %d)' % (dp, rm), sign_of(x) + to_fixed(round_to_places(x, dp, rm), dp))

    def test_toExponential(self, p, dp, rm):
        x = self.signed(self.near_digits(self.integer(1, 30)) if self.chance(0.7) else self.value())
        return Test([x], 'x.toExponential(%d, %d)' % (dp, rm),
                    sign_of(x) + to_exponential(round_to_digits(x, dp + 1, rm), dp + 1))

    def test_toPrecision(self, p, dp, rm):
        x = self.signed(self.near_digits(self.integer(1, 30)) if self.chance(0.7) else self.value())
        rounded = round_to_digits(x, p, rm)
        e = exponent(rounded)
        text = to_exponential(rounded, p) if e >= p or e <= -7 else to_fixed(rounded, p - 1 - e)
        return Test([x], 'x.toPrecision(%d, %d)' % (p, rm), sign_of(x) + text)

    def test_toFormat(self, p, dp, rm):
        values = {
            'prefix': ['', '$', '-', 'Total: '],
            'negativeSign': ['-', '(', '', '\u2212', '-$'],
            'positiveSign': ['', '+', '$'],
            'groupSeparator': [',', '.', ' ', '', '$&', '--'],
            'groupSize': [0, 1, 2, 3, 4, 7, 40, 10 ** 9],
            'secondaryGroupSize': [0, 1, 2, 3, 5, 40, 10 ** 9],
            'decimalSeparator': ['.', ',', '', '$1', ' . '],
            'fractionGroupSeparator': [' ', '', ',', '$$'],
            'fractionGroupSize': [0, 1, 2, 3, 5, 40, 10 ** 9],
            'suffix': ['', ')', '%', ' USD'],
        }
        probability = self.pick([0, 0.2, 0.5, 1])
        options = {name: self.pick(values[name]) for name in values if self.chance(probability)}
        # An option that is undefined has its default value.
        missing = [name + ': undefined' for name in values if name not in options and self.chance(0.05)]
        dp = self.places()
        x = self.near_places(dp) if self.chance(0.7) else self.signed(self.value(20))
        # The least and greatest number of decimal places, either of which can be omitted.
        if dp >= 0 and self.chance(0.5):
            dp = self.pick([[max(0, dp - self.integer(0, 20)), dp], [dp, dp + self.integer(0, 20)],
                            [None, dp], [dp, None], [dp]])
        code = 'x.toFormat(%s, %d, {%s})' % (
            json.dumps(dp), rm, ', '.join(['%s: %s' % (k, json.dumps(v)) for k, v in options.items()] + missing))
        return Test([x], code, to_format(x, dp, rm, options))

    def test_toFraction(self, p, dp, rm):
        x = self.signed(self.sparse(30) if self.chance(0.4) else self.value(20, 10))
        most = int(self.digits(25)) * 10 ** self.pick([0, 0, 10, 40]) if self.chance(0.8) else 0
        nearest = x.limit_denominator(most or x.denominator)

        def check(result):
            # There can be two fractions that are equally near.
            n, d = map(int, result.split(','))
            return (0 < d <= (most or x.denominator) and math.gcd(n, d) == 1 and
                    abs(Fraction(n, d) - x) == abs(nearest - x))

        code = 'x.toFraction(%s).map(function (n) { return n.toFixed(); })' % ('"%d"' % most if most else '')
        return Test([x], code, '%d,%d, or one as near' % (nearest.numerator, nearest.denominator), check)

    # Other bases.

    def to_string(self, base, dp, rm):
        if self.chance(0.6):
            # Values with few digits, some of which are half way between those that `dp` places can represent.
            x = Fraction(self.pick([5, 25, 75, 125, 375, 1, self.integer(0, 10 ** 9)]), 10 ** self.pick([1, 2, 3, 9]))
            x = self.signed(x + self.integer(0, 5000))
        else:
            x = self.signed(self.value(25, 12))
        n = round_to_integer(x * base ** dp, rm)
        digits = to_base(abs(n), base)
        if dp:
            digits = digits.rjust(dp + 1, '0')
            digits = (digits[:-dp] + '.' + digits[-dp:]).rstrip('0').rstrip('.')
        # Ignore the sign of zero.
        return Test([x], 'x.toString(%d).replace(/^-0$/, "0")' % base, sign_of(n) + digits)

    def test_toEvenBase(self, p, dp, rm):
        return self.to_string(2 * self.integer(1, 18), dp, rm)

    def test_toOddBase(self, p, dp, rm):
        return self.to_string(2 * self.integer(1, 17) + 1, dp, rm)

    def test_fromBase(self, p, dp, rm):
        base = self.integer(2, 36)
        places = self.integer(0, 20)
        n = self.signed(int(self.digits(25)))
        digits = to_base(abs(n), base).rjust(places + 1, '0')
        if places:
            digits = digits[:-places] + '.' + digits[-places:]
        return Test([], 'new BigNumber("%s", %d)' % (sign_of(n) + digits, base),
                    round_to_places(Fraction(n, base ** places), dp, rm))


OPERATIONS = [name[5:] for name in vars(Generator) if name.startswith('test_')]


# -------------------------------------------- Running ------------------------------------------- #


def create_test(generator, operation, use_range):
    """
    Return a random test. If `use_range` is true, use a small RANGE, and return None if the test can't be used with it.
    """
    limit = generator.integer(1, 30) if use_range else 0
    p = generator.integer(1, 12 if generator.chance(0.5) else 40)
    dp = generator.integer(0, generator.pick([3, 25]))
    rm = generator.integer(0, 8)
    test = getattr(generator, 'test_' + operation)(p, dp, rm)
    test.settings.update(DECIMAL_PLACES=dp, ROUNDING_MODE=rm)

    if isinstance(test.expected, str):
        return None if use_range else test

    e = exponent(test.expected) if test.expected else 0
    if use_range:
        if any(x and abs(exponent(x)) > limit for x in test.args):
            return None
        test.settings.update(RANGE=limit)
    if use_range and e > limit:
        test.expected = sign_of(test.expected) + 'Infinity'
    else:
        test.expected = '0e+0' if use_range and e < -limit else to_text(test.expected)
    return test


def describe(test, result):
    """Return a failure as code that can be run, followed by both results."""
    return ('  BigNumber.config(%s)\n  args = %s.map(function (x) { return new BigNumber(x); })\n'
            '  x = args[0], y = args[1]\n  %s\n    bignumber.js %s\n    expected     %s' % (
                json.dumps(test.settings), json.dumps([to_text(x) for x in test.args]), test.code, result,
                test.expected))


def run_batch(operation, seed, number, use_range, file):
    """Return the number of tests, and a description of each failure."""
    generator = Generator(seed)
    tests = [create_test(generator, operation, use_range) for _ in range(number)]
    tests = [test for test in tests if test]
    if not tests:
        return operation, 0, []

    lines = [json.dumps([test.settings, [to_text(x) for x in test.args], test.code]) for test in tests]
    process = subprocess.Popen(['node', '-e', NODE, file], stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    try:
        output, _ = process.communicate('\n'.join(lines).encode(), timeout=TIMEOUT)
    except subprocess.TimeoutExpired:
        process.kill()
        output, _ = process.communicate()
        output += b'"did not return"\n'
    else:
        if process.returncode:
            raise RuntimeError('Node.js failed')

    results = [json.loads(line) for line in output.decode().splitlines()]
    return operation, len(results), [
        describe(test, result) for test, result in zip(tests, results)
        if not (test.check(result) if test.check and result[:1] in '-0123456789' else result == test.expected)]


def main():
    parser = argparse.ArgumentParser(
        description='Compare bignumber.js with Python and mpmath. The operations are: ' + ' '.join(OPERATIONS))
    add = parser.add_argument
    add('operations', nargs='*', metavar='operation', help='the operations to test (all)')
    add('-n', '--number', type=int, default=10000, help='number of tests of each operation (10000)')
    add('-j', '--jobs', type=int, default=os.cpu_count(), help='number of processes (the number of cores)')
    add('-r', '--range', action='store_true', help='use a small RANGE, for the operations that return a BigNumber')
    add('-s', '--seed', type=int, default=random.randrange(10 ** 6),
        help='repeat the tests of an earlier run that had the same number and range options')
    add('--show', type=int, default=3, help='number of failures to show for each operation (3)')
    add('--file', default=os.path.join(HERE, '..', '..', 'dist', 'bignumber.cjs'),
        help='bignumber.cjs or bignumber.mjs (../../dist/bignumber.cjs)')
    options = parser.parse_args()

    operations = options.operations or OPERATIONS
    for name in operations:
        if name not in OPERATIONS:
            parser.error('unknown operation: ' + name)
    if options.jobs < 1 or options.number < 1:
        parser.error('the number of tests and processes must be at least 1')
    file = os.path.abspath(options.file)
    if not os.path.isfile(file):
        parser.error('file not found: ' + options.file)

    # The results of toFormat may have characters that a terminal can't show.
    sys.stdout.reconfigure(errors='backslashreplace')

    start = time.time()
    print('%s with mpmath %s: %d tests of each operation%s, seed %d' % (
        os.path.basename(file), MPMATH_VERSION, options.number, ' with a small RANGE' if options.range else '',
        options.seed), flush=True)

    # Each batch has its own seed, so that the tests don't depend on the other operations or the number of processes.
    is_failed = False
    with ProcessPoolExecutor(options.jobs) as pool:
        batches = [
            [pool.submit(run_batch, name, '%d %s %d' % (options.seed, name, i), min(BATCH, options.number - i),
                         options.range, file) for i in range(0, options.number, BATCH)]
            for name in operations]
        for batch in batches:
            results = [future.result() for future in batch]
            count = sum(result[1] for result in results)
            failures = [failure for result in results for failure in result[2]]
            for failure in failures[:options.show]:
                print(failure)
            if count:
                print('%-13s %9d tests, %d wrong' % (results[0][0], count, len(failures)), flush=True)
            is_failed = is_failed or bool(failures)

    print('%.0f seconds' % (time.time() - start))
    sys.exit(1 if is_failed else 0)


if __name__ == '__main__':
    main()
