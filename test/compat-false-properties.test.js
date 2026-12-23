'use strict';
// scripts/compat.js reads a property declared `false` (forbidden) as a declared property, not a missing one.
// ai.creation@1 1.1.0 (released in v0.489.0) forbids note on verified evidence and check/checked_at on uncertain
// evidence; the gate read those as removed and failed every commit after the tag. Forbidding a property that was
// allowed is still breaking, and a real removal still is.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { compare, problems } = require('../scripts/compat.js');

const run = (a, b) => { problems.length = 0; compare('x', a, b, ''); return problems.slice(); };
const obj = (properties) => ({ type: 'object', properties });

assert.deepStrictEqual(run(obj({ note: false, check: { type: 'string' } }), obj({ note: false, check: { type: 'string' } })), [],
    'a property kept forbidden is not a change');
assert.deepStrictEqual(run(obj({ note: false }), obj({ note: { type: 'string' } })), [], 'allowing a forbidden property widens');
assert.deepStrictEqual(run(obj({ note: false }), obj({})), [], 'dropping a forbidden property widens');
assert.deepStrictEqual(run(obj({ note: { type: 'string' } }), obj({ note: false })), ['x : property "note" now forbidden'],
    'forbidding an allowed property breaks');
assert.deepStrictEqual(run(obj({ note: { type: 'string' } }), obj({})), ['x : property "note" removed'], 'a removed property breaks');
assert.deepStrictEqual(run(obj({ note: true }), obj({})), ['x : property "note" removed'], 'a removed `true` property breaks');
assert.deepStrictEqual(run(obj({ n: { type: 'string' } }), obj({ n: { type: 'number' } })), ['x .n: type "string" -> "number"'],
    'a changed type under a present property still breaks');

// The released schema that tripped the gate, against itself.
const creation = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts', 'ai', 'creation.v1.json'), 'utf8'));
assert.deepStrictEqual(run(creation, JSON.parse(JSON.stringify(creation))), [], 'ai.creation@1 compared with itself has no breaking change');
problems.length = 0;

console.log('compat false properties: 8 checks passed');
