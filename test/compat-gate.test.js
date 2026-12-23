'use strict';
// The compatibility gate (scripts/compat.js) reads a property schema of `false` as "forbidden here", not as removed:
// a oneOf branch may forbid another branch's fields (ai.creation@1's evidence), and comparing such a schema with
// itself is no breaking change. A property that is gone, or newly forbidden, still is one.
const assert = require('node:assert/strict');
const { compare } = require('../scripts/compat.js');

const run = (a, b) => compare('x', a, b, '', []);
const branch = (props) => ({ type: 'object', additionalProperties: false, properties: props });

const creation = require('../contracts/ai/creation.v1.json');
assert.deepEqual(run(creation, structuredClone(creation)), [], 'ai.creation@1 against itself has no breaking change');

const before = { type: 'object', properties: { e: { oneOf: [branch({ status: { const: 'verified' }, check: { type: 'string' }, note: false }), branch({ status: { const: 'uncertain' }, note: { type: 'string' }, check: false })] } } };
assert.deepEqual(run(before, structuredClone(before)), [], 'a property forbidden before and after is unchanged');

const widened = structuredClone(before);
widened.properties.e.oneOf[0].properties.note = { type: 'string' };
assert.deepEqual(run(before, widened), [], 'allowing a property that was forbidden only widens');

const forbidden = structuredClone(before);
forbidden.properties.e.oneOf[0].properties.check = false;
assert.deepEqual(run(before, forbidden), ['x .e|0: property "check" removed'], 'forbidding a property that was allowed is a removal');

const gone = structuredClone(before);
delete gone.properties.e.oneOf[1].properties.note;
assert.deepEqual(run(before, gone), ['x .e|1: property "note" removed'], 'a property that is gone is still a removal');

const retyped = structuredClone(before);
retyped.properties.e.oneOf[0].properties.check = { type: 'number' };
assert.deepEqual(run(before, retyped), ['x .e|0.check: type "string" -> "number"'], 'a nested type change is still found');

console.log('compat gate: forbidden properties compared, removals and type changes still caught');
