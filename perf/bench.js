/*
 * Compare the speed of two builds of bignumber.js, to check whether a change makes it faster or slower.
 *
 *   node bench                           compare dist/bignumber.cjs with that of the last commit
 *   node bench plus div                  only these operations
 *   node bench --base v11.1.5            compare with that of a tag, branch or commit
 *   node bench --base path/to/file.cjs   compare with a file
 *   node bench --digits 20,1000          the numbers of digits of the operands
 *   node bench --help
 *
 * For a browser, open bench.html, which also uses this file. JavaScript engines differ, so what is faster in Node.js may
 * not be in Firefox.
 *
 * The two builds are given the same operands, and are timed alternately after the code has been run for long enough for
 * the engine to optimise it. It may not do that in the same way each time, so this is repeated a number of times, each in
 * a new process, or a new iframe in a browser. The times are the medians of the fastest in each. The change is the median
 * of the change in each, and is only marked if they all agree on its direction.
 *
 * Requires Node.js 18.3 or later, or a recent browser.
 */

// The number of repeats, which must be even so that each of the builds is first in half of them.
const REPEATS = 6;

// For each repeat, the number of operands and the number of timings of each build. The least time of each timing, and the
// time allowed for the code to be optimised, are in milliseconds.
const OPERANDS = 64;
const TIMINGS = 15;
const LEAST_TIME = 4;
const WARM_UP = 400;

// A change is marked if it is at least this percentage, and all of the repeats agree on its direction.
const LEAST_CHANGE = 4;

const DEFAULT_DIGITS = '10,100';

// Each function is passed BigNumbers x and y, the string value of x, and the constructor.
// The operands are positive, and have one digit before the decimal point.
const OPERATIONS = {
  parse: (x, y, s, BigNumber) => new BigNumber(s),
  copy: (x, y, s, BigNumber) => new BigNumber(x),
  plus: (x, y) => x.plus(y),
  minus: (x, y) => x.minus(y),
  times: (x, y) => x.times(y),
  div: (x, y) => x.div(y),
  mod: (x, y) => x.mod(y),
  pow: (x) => x.pow(5),
  powreal: (x, y) => x.pow(y),
  sqrt: (x) => x.sqrt(),
  exp: (x) => x.exp(),
  ln: (x) => x.ln(),
  lt: (x, y) => x.lt(y),
  dp: (x) => x.dp(5),
  toString: (x) => x.toString(),
  toFixed: (x) => x.toFixed(5),
  toFormat: (x) => x.toFormat(5),
  toBase: (x) => x.toString(16),
  fromBase: (x, y, s, BigNumber) => new BigNumber(s, 11)
};


// ------------------------------------------- Timing --------------------------------------------- //


// Return the same random operands each time. The numbers are from the mulberry32 generator.
function randomOperands(digits) {
  let seed = digits;

  function randomInt(min, max) {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, seed | 1);
    t = t + Math.imul(t ^ t >>> 7, t | 61) ^ t;
    return min + Math.floor(((t ^ t >>> 14) >>> 0) / 0x100000000 * (max - min + 1));
  }

  return Array.from({ length: OPERANDS }, () => {
    let s = randomInt(1, 9) + (digits > 1 ? '.' : '');
    for (let i = 2; i < digits; i++) s += randomInt(0, 9);
    return digits > 1 ? s + randomInt(1, 9) : s;
  });
}

function median(values) {
  values = values.slice().sort((a, b) => a - b);
  const i = values.length >> 1;
  return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
}

// Return the smallest difference that the clock can show, in milliseconds. Browsers limit it for security.
function clockResolution() {
  let least = Infinity;
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    let now;
    while ((now = performance.now()) === start);
    least = Math.min(least, now - start);
  }
  return least;
}

// Return a function that returns the time taken by `count` calls of an operation, in milliseconds.
function createTimer(BigNumber, operation, digits) {
  const strings = randomOperands(digits);

  BigNumber.config({ DECIMAL_PLACES: Math.max(digits, 20) });
  const values = strings.map((s) => new BigNumber(s));

  // Throw now if this build doesn't have the method.
  operation(values[0], values[1], strings[0], BigNumber);

  return (count) => {
    let result;
    const start = performance.now();
    for (let i = 0; i < count; i++) {
      const j = i % OPERANDS;
      result = operation(values[j], values[(j + 1) % OPERANDS], strings[j], BigNumber);
    }
    const time = performance.now() - start;

    // Use the result, so that the calls can't be optimised away.
    if (result === undefined) throw Error('no result');
    return time;
  };
}

// Return the least time of a call for each of the builds, in nanoseconds, or null for one that doesn't support it.
// This is what is run in each process or iframe. `builds` is an array of BigNumber constructors.
function timeBuilds(builds, name, digits) {
  let count = 1;

  const timers = builds.map((BigNumber) => {
    try {
      return createTimer(BigNumber, OPERATIONS[name], digits);
    } catch (e) {
      return null;
    }
  });
  if (timers.includes(null)) return timers.map((timer) => timer && 0);

  // The clock of a browser may only change once a millisecond, so use fewer but longer timings.
  const leastTime = Math.max(LEAST_TIME, 50 * clockResolution());
  const timings = leastTime > LEAST_TIME ? 5 : TIMINGS;

  // Find the number of calls that takes long enough to be timed accurately, once the code has been optimised.
  timers.forEach((timer) => {
    for (let total = 0; total < WARM_UP;) {
      const time = timer(count);
      total += time;
      if (time < leastTime) count *= 2;
    }
  });

  const least = timers.map(() => Infinity);
  for (let i = 0; i < timings; i++) {
    timers.forEach((timer, j) => { least[j] = Math.min(least[j], timer(count)); });
  }
  return least.map((time) => time / count * 1e6);
}


// ------------------------------------------- Results -------------------------------------------- //


// Return a line of the results, for an operation and number of digits. `base` is the name of the base build.
// `repeat(isReversed)` returns a promise of the times of the two builds, from `timeBuilds`.
async function compare(repeat, name, digits, base, jobs = 1) {
  const results = [];

  for (let i = 0; i < REPEATS; i += jobs) {
    const count = Math.min(jobs, REPEATS - i);

    // Alternate which build is loaded and timed first.
    results.push(...await Promise.all(Array.from({ length: count }, (_, j) => repeat((i + j) % 2 == 1))));
    if (results[0].includes(null)) break;
  }

  const line = name.padEnd(11) + (digits + '').padStart(6);

  if (results[0].includes(null)) {
    const [hasBase, hasCurrent] = results[0].map((time) => time !== null);
    return line + '  not supported by ' + (hasBase ? 'the current build' : hasCurrent ? base : 'either build');
  }

  const changes = results.map((times) => (times[1] / times[0] - 1) * 100);
  const change = median(changes);
  const isMarked = Math.abs(change) >= LEAST_CHANGE && changes.every((value) => value > 0 == change > 0);

  return line + formatTime(median(results.map((times) => times[0]))).padStart(16) +
    formatTime(median(results.map((times) => times[1]))).padStart(12) +
    ((change < 0 ? '' : '+') + change.toFixed(1) + '%').padStart(10) +
    (isMarked ? change > 0 ? '  slower' : '  faster' : '');
}

function formatTime(time) {
  return time < 1e4 ? time.toFixed(time < 100 ? 1 : 0) + ' ns' : (time / 1e3).toFixed(time < 1e5 ? 1 : 0) + ' us';
}

function formatHeading(base) {
  return 'operation  digits' + base.slice(-14).padStart(16) + 'current'.padStart(12) + 'change'.padStart(10);
}

// Return the numbers of digits from a string such as '10,100', or null if it is invalid.
function parseDigits(text) {
  const sizes = text.split(',').map(Number);
  return sizes.every((size) => Number.isInteger(size) && size > 0) ? sizes : null;
}


// ------------------------------------------- Node.js -------------------------------------------- //


async function runInNode() {
  const { execFile, execFileSync } = require('child_process');
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { parseArgs, promisify } = require('util');

  const execFileAsync = promisify(execFile);
  const root = path.join(__dirname, '..');
  const build = 'dist/bignumber.cjs';

  function fail(message) {
    console.error('bench: ' + message);
    process.exit(1);
  }

  // Return the source code of the build that is in a file, or in a commit.
  function readBase(base) {
    if (fs.existsSync(base) && fs.statSync(base).isFile()) return fs.readFileSync(base, 'utf8');
    try {
      return execFileSync('git', ['show', base + ':' + build], {
        cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']
      });
    } catch (e) {
      fail('not a file, or a commit that has ' + build + ': ' + base);
    }
  }

  // This is one of the processes started below.
  if (process.argv[2] == '--repeat') {
    const [files, name, digits] = JSON.parse(process.argv[3]);
    console.log(JSON.stringify(timeBuilds(files.map((file) => require(file)), name, digits)));
    return;
  }

  let parsed;
  try {
    parsed = parseArgs({
      options: {
        base: { type: 'string', short: 'b', default: 'HEAD' },
        digits: { type: 'string', short: 'd', default: DEFAULT_DIGITS },
        file: { type: 'string', short: 'f', default: path.join(root, build) },
        help: { type: 'boolean', short: 'h' }
      },
      allowPositionals: true
    });
  } catch (e) {
    fail(e.message);
  }

  const { base, digits, file, help } = parsed.values;

  if (help) {
    console.log('Usage: node bench [operation]... [options]\n\nThe operations are: ' + Object.keys(OPERATIONS).join(' ') +
      '\nIf no operation is given they are all timed.\n\nOptions:\n' +
      '  -b, --base    the build to compare with: a tag, branch or commit, or a file (HEAD)\n' +
      '  -d, --digits  the numbers of digits of the operands, and of DECIMAL_PLACES if above 20 (' + DEFAULT_DIGITS + ')\n' +
      '  -f, --file    the current build (' + build + ')\n' +
      '  -h, --help    show this');
    return;
  }

  const names = parsed.positionals.length ? parsed.positionals : Object.keys(OPERATIONS);
  names.forEach((name) => {
    if (!Object.hasOwn(OPERATIONS, name)) fail('unknown operation: ' + name);
  });
  const sizes = parseDigits(digits);
  if (!sizes) fail('invalid digits: ' + digits);
  if (!fs.existsSync(file)) fail('file not found: ' + file);

  const sources = [readBase(base), fs.readFileSync(file, 'utf8')];
  if (sources[0] === sources[1]) console.log('The two builds are the same, so any differences are noise.\n');

  // Use copies, in case the build is changed meanwhile.
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-'));
  process.on('exit', () => fs.rmSync(directory, { recursive: true, force: true }));
  process.on('SIGINT', () => process.exit(1));
  const files = sources.map((source, i) => {
    const copy = path.join(directory, i + '.cjs');
    fs.writeFileSync(copy, source);
    return copy;
  });

  // Leave half of the processor's cores free, so that the processes don't slow each other down.
  const jobs = Math.max(1, os.cpus().length >> 1);

  console.log(formatHeading(base));
  for (const name of names) {
    for (const size of sizes) {
      console.log(await compare(async (isReversed) => {
        const order = isReversed ? files.slice().reverse() : files;
        const { stdout } = await execFileAsync(process.execPath,
          [__filename, '--repeat', JSON.stringify([order, name, size])]);
        const times = JSON.parse(stdout);
        return isReversed ? times.reverse() : times;
      }, name, size, base, jobs));
    }
  }
}


if (typeof window == 'undefined') runInNode();
