'use strict';
// The compatibility gate (scripts/compat.js) must read a property whose schema is the boolean `false` (forbidden, as
// ai.creation@1 evidence uses `note`, `check` and `checked_at` to keep its two oneOf branches apart) as a declared
// property. Before, `!(b.properties)[k]` took `false` for a missing key, so every release tag carrying ai.creation
// 1.1.0 (v0.489.0 on) failed the gate against the unchanged file. A key that really goes away, or an allowed
// property turned to `false`, still breaks.
const assert = require('node:assert/strict');
const { compare, problems } = require('../scripts/compat.js');
const creation = require('../contracts/ai/creation.v1.json');

const run = (a, b) => { problems.length = 0; compare('x', a, b, ''); return problems.slice(); };
const obj = (properties) => ({ type: 'object', properties });

assert.deepEqual(run(creation, JSON.parse(JSON.stringify(creation))), [], 'ai.creation@1 compared with itself has no breaking change');
assert.deepEqual(run(obj({ note: false }), obj({ note: false })), [], 'a property forbidden before and after is unchanged');
assert.deepEqual(run(obj({ note: false }), obj({ note: { type: 'string' } })), [], 'allowing a forbidden property only widens');
assert.deepEqual(run(obj({ note: { type: 'string' } }), obj({})), ['x : property "note" removed'], 'a property whose key is gone is removed');
assert.deepEqual(run(obj({ note: false }), obj({})), ['x : property "note" removed'], 'a forbidden property whose key is gone is still reported');
assert.deepEqual(run(obj({ note: { type: 'string' } }), obj({ note: false })), ['x : property "note" now forbidden'], 'an allowed property newly forbidden breaks');
assert.deepEqual(run(obj({ n: { type: 'string' } }), obj({ n: { type: 'number' } })), ['x .n: type "string" -> "number"'], 'nested changes are still compared');
assert.deepEqual(run({ oneOf: [obj({ check: false })] }, { oneOf: [obj({ check: false })] }), [], 'a oneOf branch keeps a forbidden property unchanged');
assert.deepEqual(run({ oneOf: [obj({ check: false })] }, { oneOf: [obj({ check: { type: 'string' } })] }), [], 'a oneOf branch allowing a forbidden property only widens');
problems.length = 0;
console.log('compat gate: a `false` property schema is declared, a missing key or a newly forbidden one breaks (9 cases)');
