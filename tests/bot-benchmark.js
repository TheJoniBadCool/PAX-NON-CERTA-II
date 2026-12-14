// Run with: node tests/bot-benchmark.js
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { benchmark, compare } = require('../scripts/bot-benchmark');
const recorded = require('./bot-benchmark-baseline.json');

const config = { seed: 'regression', samples: 3, size: 12 };
const first = benchmark(config);
assert.deepEqual(benchmark(config), first, 'A benchmark is reproducible with the same seed and code');
assert.equal(first.results.length, 12);
assert.equal(first.summary.samples, 12);
assert.match(first.botVersion, /^[a-f0-9]{64}$/);
assert.match(first.limitations, /not host-sanitized or resolved/);
for (const result of first.results) {
    assert.equal(result.missionPoints, result.completed ? 2 : 0);
    assert.equal(result.completed, result.completionRound !== null);
}
for (const group of Object.values(first.summary.cases)) {
    assert.equal(group.samples, 3);
    assert(group.wilson95[0] <= group.completionRate && group.wilson95[1] >= group.completionRate);
}
assert.deepEqual(compare(first, first), {
    baselineBotVersion: first.botVersion, improved: 0, regressed: 0, unchanged: 12,
    faster: 0, slower: 0, moveChange: 0
});
const baseline = JSON.parse(JSON.stringify(first));
baseline.results[0].completed = !first.results[0].completed;
baseline.results[0].completionRound = baseline.results[0].completed ? 12 : null;
const comparison = compare(first, baseline);
assert.equal(comparison.improved + comparison.regressed, 1, 'Paired changes are counted');
baseline.results[0].target[0]++;
assert.throws(() => compare(first, baseline), /scenario mismatch/);
assert.throws(() => compare(first, benchmark({ ...config, seed: 'other' })), /configuration/);
assert.throws(() => benchmark({ ...config, samples: 0 }), /configuration/);
assert.equal(benchmark({ ...config, size: 16, samples: 1 }).results.length, 4);
const recordedRun = benchmark({ seed: recorded.seed, samples: recorded.samplesPerCase, size: recorded.boardSize });
const recordedComparison = compare(recordedRun, recorded);
assert.equal(recordedComparison.improved + recordedComparison.regressed + recordedComparison.unchanged, 16);
const cli = spawnSync(process.execPath, ['scripts/bot-benchmark.js', '--samples', '1', '--seed', 'cli'],
    { encoding: 'utf8' });
assert.equal(cli.status, 0, cli.stderr);
assert.equal(JSON.parse(cli.stdout).summary.samples, 4);
const badCli = spawnSync(process.execPath, ['scripts/bot-benchmark.js', '--samples', 'nope'],
    { encoding: 'utf8' });
assert.notEqual(badCli.status, 0);
assert.match(badCli.stderr, /Invalid benchmark configuration/);
console.log('Seeded bot benchmark checks passed.');
