'use strict';
// compat-false-properties: scripts/compat.js reads a property declared `false` (forbidden) as a property, not as
// a missing one. ai.creation@1 1.1.0 forbids `note` on a verified evidence and `check`/`checked_at` on an
// uncertain one; the gate used to report the unchanged schema against itself as three removed properties, which
// turned every run red once v0.489.0 (the first tag carrying it) became the base.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { compare } = require('../scripts/compat.js');

const ROOT = path.join(__dirname, '..');
let checks = 0;
const breaks = (a, b) => { const out = []; compare('x', a, b, '', out); return out; };

// The unchanged ai.creation schema compared with itself breaks nobody.
const creation = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/ai/creation.v1.json'), 'utf8'));
assert.deepEqual(breaks(creation, structuredClone(creation)), [], 'ai.creation against itself has no breaking change');
checks++;

const obj = (properties) => ({ type: 'object', properties });
// Keeping, dropping or allowing a forbidden property only widens what is accepted.
assert.deepEqual(breaks(obj({ a: { type: 'string' }, note: false }), obj({ a: { type: 'string' }, note: false })), [], 'a forbidden property kept forbidden');
checks++;
assert.deepEqual(breaks(obj({ a: { type: 'string' }, note: false }), obj({ a: { type: 'string' } })), [], 'a forbidden property dropped');
checks++;
assert.deepEqual(breaks(obj({ note: false }), obj({ note: { type: 'string' } })), [], 'a forbidden property allowed');
checks++;
// Removing an allowed property, or forbidding it, still breaks.
assert.deepEqual(breaks(obj({ a: { type: 'string' } }), obj({})), ['x : property "a" removed'], 'an allowed property removed');
checks++;
assert.deepEqual(breaks(obj({ a: { type: 'string' } }), obj({ a: false })), ['x : property "a" now forbidden'], 'an allowed property forbidden');
checks++;
// The same rules hold inside oneOf branches, where ai.creation declares them.
assert.deepEqual(breaks({ oneOf: [obj({ a: { type: 'string' }, b: false })] }, { oneOf: [obj({ a: false, b: false })] }), ['x |0: property "a" now forbidden'], 'oneOf branch: forbidding breaks, a kept ban does not');
checks++;
// Requiring the script runs no gate and does not exit.
assert.equal(typeof compare, 'function', 'scripts/compat.js exports compare');
checks++;

// The gate itself passes against v0.489.0, the release that first carried the forbidden evidence properties.
const tag = spawnSync('git', ['-C', ROOT, 'rev-parse', '--verify', '--quiet', 'v0.489.0^{commit}'], { encoding: 'utf8' });
if (tag.status === 0) {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/compat.js'), 'v0.489.0'], { encoding: 'utf8' });
    assert.equal(r.status, 0, `compat vs v0.489.0 passes: ${r.stdout}${r.stderr}`);
    assert.doesNotMatch(`${r.stdout}${r.stderr}`, /ai\.creation/, 'compat vs v0.489.0 reports nothing on ai.creation');
    checks += 2;
} else {
    console.log('compat-false-properties: skipped (tag v0.489.0 not fetched)');
}

console.log(`compat-false-properties: ${checks} checks passed`);
