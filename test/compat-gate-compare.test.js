'use strict';
/**
 * The backward-compatibility gate (scripts/compat.js) reads a `false` property schema - "this property must not
 * be sent", as ai.creation@1 1.1.0's evidence states use - as a listed property. Before, it read `false` as a
 * missing one, so ai.creation compared with itself reported three removed properties and every run after
 * v0.489.0 failed.
 * test/compat-gate.test.js runs the same rule in a throwaway repository; this file checks compare() directly.
 *   node test/compat-gate-compare.test.js
 */
const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { compare, problems } = require('../scripts/compat.js');

const ROOT = path.join(__dirname, '..');
const breaks = (a, b) => { problems.length = 0; compare('x.test', a, b, ''); const out = problems.slice(); problems.length = 0; return out; };
const object = (properties, extra = {}) => ({ type: 'object', additionalProperties: false, properties, ...extra });

// The contract that turned the gate red: every schema compared with itself has no breaking change.
const creation = require('../contracts/ai/creation.v1.json');
assert.deepStrictEqual(breaks(creation, JSON.parse(JSON.stringify(creation))), [], 'ai.creation@1 compared with itself is unchanged');
assert.deepStrictEqual(breaks(object({ note: false }), object({ note: false })), [], 'a forbidden property kept forbidden is unchanged');

// Allowing a forbidden property only widens. A forbidden key that goes away is still reported as removed (main's
// rule, test/compat-false-property.test.js): the gate flags every key that is gone.
assert.deepStrictEqual(breaks(object({ a: { type: 'string' }, note: false }), object({ a: { type: 'string' } })), ['x.test : property "note" removed'], 'a forbidden key that goes away is reported');
assert.deepStrictEqual(breaks(object({ note: false }), object({ note: { type: 'string' } })), [], 'allowing a forbidden property only widens');

// Narrowing still breaks: a property removed, or turned into `false`, and the same inside a oneOf branch.
assert.deepStrictEqual(breaks(object({ note: { type: 'string' } }), object({})), ['x.test : property "note" removed'], 'a removed property breaks');
assert.deepStrictEqual(breaks(object({ note: { type: 'string' } }), object({ note: false })), ['x.test : property "note" now forbidden'], 'a property turned into false breaks');
assert.deepStrictEqual(
    breaks({ oneOf: [object({ check: { type: 'string' }, note: false })] }, { oneOf: [object({ check: false, note: false })] }),
    ['x.test |0: property "check" now forbidden'],
    'a oneOf branch that forbids an allowed property breaks');
assert.deepStrictEqual(breaks(object({ n: { type: 'string' } }), object({ n: { type: 'number' } })), ['x.test .n: type "string" -> "number"'], 'a changed type still breaks');

// A fixed list that gives way to a pattern (openre's platforms: "any platform id") widens while the pattern takes
// every value the list had; a value the pattern refuses is removed, and so is one left out of a shorter list.
const list = { enum: ['twitch', 'kick', 'youtube'] };
assert.deepStrictEqual(breaks(list, { type: 'string', pattern: '^[a-z][a-z0-9-]{1,39}$' }), [], 'an enum that becomes a pattern taking all of it widens');
assert.deepStrictEqual(breaks(list, { type: 'string', pattern: '^(twitch|kick)$' }), ['x.test : enum value "youtube" removed'], 'a pattern that refuses an old value breaks');
assert.deepStrictEqual(breaks(list, { enum: ['twitch', 'kick'] }), ['x.test : enum value "youtube" removed'], 'a value left out of the list still breaks');
assert.deepStrictEqual(breaks(list, { const: 'kick' }), ['x.test : enum value "twitch" removed', 'x.test : enum value "youtube" removed'], 'a const keeps only itself');

// End to end: the committed tree compared with its own commit has no breaking change (red before the fix).
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts/compat.js'), 'HEAD'], { encoding: 'utf8' });
assert.equal(run.status, 0, `compat.js against HEAD: ${run.stdout}${run.stderr}`);

console.log('compat gate: a false property schema is a listed property; removals and new prohibitions still break');
