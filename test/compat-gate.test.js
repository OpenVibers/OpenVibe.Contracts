'use strict';
/**
 * The backward-compatibility gate (scripts/compat.js) reads a `false` property schema - "this property must not
 * be sent", as ai.creation@1 1.1.0's evidence states use - as a listed property. Before, it read `false` as a
 * missing one, so ai.creation compared with itself reported three removed properties and every run after
 * v0.489.0 failed.
 *   node test/compat-gate.test.js
 */
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { compare } = require('../scripts/compat.js');

const ROOT = path.join(__dirname, '..');
const breaks = (a, b) => { const problems = []; compare(problems, 'x.test', a, b, ''); return problems; };
const object = (properties, extra = {}) => ({ type: 'object', additionalProperties: false, properties, ...extra });

// The contract that turned the gate red: every schema compared with itself has no breaking change.
const creation = require('../contracts/ai/creation.v1.json');
assert.deepStrictEqual(breaks(creation, JSON.parse(JSON.stringify(creation))), [], 'ai.creation@1 compared with itself is unchanged');
assert.deepStrictEqual(breaks(object({ note: false }), object({ note: false })), [], 'a forbidden property kept forbidden is unchanged');

// Widening is not a break: a forbidden property dropped, or allowed.
assert.deepStrictEqual(breaks(object({ a: { type: 'string' }, note: false }), object({ a: { type: 'string' } })), [], 'dropping a forbidden property only widens');
assert.deepStrictEqual(breaks(object({ note: false }), object({ note: { type: 'string' } })), [], 'allowing a forbidden property only widens');

// Narrowing still breaks: a property removed, or turned into `false`, and the same inside a oneOf branch.
assert.deepStrictEqual(breaks(object({ note: { type: 'string' } }), object({})), ['x.test : property "note" removed'], 'a removed property breaks');
assert.deepStrictEqual(breaks(object({ note: { type: 'string' } }), object({ note: false })), ['x.test : property "note" now forbidden'], 'a property turned into false breaks');
assert.deepStrictEqual(
    breaks({ oneOf: [object({ check: { type: 'string' }, note: false })] }, { oneOf: [object({ check: false, note: false })] }),
    ['x.test |0: property "check" now forbidden'],
    'a oneOf branch that forbids an allowed property breaks');
assert.deepStrictEqual(breaks(object({ n: { type: 'string' } }), object({ n: { type: 'number' } })), ['x.test .n: type "string" -> "number"'], 'a changed type still breaks');

// End to end: the committed tree compared with its own commit has no breaking change (red before the fix).
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/compat.js'), 'HEAD'], { encoding: 'utf8' });
assert.equal(run.status, 0, `compat.js against HEAD: ${run.stdout}${run.stderr}`);

console.log('compat gate: a false property schema is a listed property; removals and new prohibitions still break');
