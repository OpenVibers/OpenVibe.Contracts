'use strict';
// The compatibility gate (scripts/compat.js) reads a property whose schema is the boolean `false`
// ("never present", as ai.creation@1 evidence uses for `note`, `check` and `checked_at`) as a
// declared property. Comparing such a schema with itself is clean; a property that really goes
// away, or that becomes `false`, is still a breaking change.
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
assert.deepEqual(run(obj({ note: { type: 'string' } }), obj({ note: false })), ['x : property "note" now forbidden'], 'a property newly forbidden is a breaking change');
assert.deepEqual(run(obj({ n: { type: 'string' } }), obj({ n: { type: 'number' } })), ['x .n: type "string" -> "number"'], 'nested changes are still compared');
assert.deepEqual(run({ oneOf: [obj({ check: false })] }, { oneOf: [obj({ check: { type: 'string' } })] }), [], 'oneOf branches compare a forbidden property the same way');
problems.length = 0;
console.log('compat gate: 8 cases passed; a `false` property schema is a declared property, a missing key or a newly forbidden one breaks');
