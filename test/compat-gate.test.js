'use strict';
// The backward-compatibility gate (scripts/compat.js) on boolean property schemas. `"x": false` forbids a property;
// a schema that forbids it at the base tag and still forbids it now has not removed anything (ai.creation@1 1.1.0's
// evidence branches made every comparison against v0.489.0 fail). Allowed before and forbidden now is a removal.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const { compare } = require('../scripts/compat.js');

const branch = (props) => ({ type: 'object', additionalProperties: false, properties: { status: { const: 'x' }, ...props } });
const diff = (a, b) => compare('t', a, b, '', []);

// Unchanged: forbidden on both sides is not a removal, at the top level and inside a oneOf branch.
assert.deepStrictEqual(diff(branch({ note: false }), branch({ note: false })), [], 'a property forbidden before and after is unchanged');
const evidence = (a, b) => ({ type: 'object', properties: { evidence: { oneOf: [a, b] } } });
const verified = branch({ check: { type: 'string' }, note: false });
const uncertain = branch({ note: { type: 'string' }, check: false, checked_at: false });
assert.deepStrictEqual(diff(evidence(verified, uncertain), evidence(verified, uncertain)), [], 'identical oneOf branches with forbidden properties are unchanged');

// The real schema compared with itself, as at a release tag that already holds it.
const creation = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts/ai/creation.v1.json'), 'utf8'));
assert.deepStrictEqual(diff(creation, JSON.parse(JSON.stringify(creation))), [], 'ai.creation@1 against itself has no breaking change');

// Still breaking: a property dropped, or one that was allowed and is now forbidden.
assert.deepStrictEqual(diff(branch({ note: { type: 'string' } }), branch({})), ['t : property "note" removed'], 'a dropped property is a removal');
assert.deepStrictEqual(diff(branch({ note: { type: 'string' } }), branch({ note: false })), ['t : property "note" removed'], 'allowed then forbidden is a removal');
// Widening: forbidden then allowed is not.
assert.deepStrictEqual(diff(branch({ note: false }), branch({ note: { type: 'string' } })), [], 'forbidden then allowed only widens');

console.log('compat gate: boolean property schemas compare as unchanged, removed or widened');
