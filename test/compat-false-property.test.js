'use strict';
// scripts/compat.js and a property declared `false`. ai.creation@1 1.1.0 forbids `note` on a verified proof and
// `check`/`checked_at` on an uncertain one with `"note": false`; the gate read that falsy schema as a removed
// property, so every commit after v0.489.0 failed against an unchanged file. A forbidden property is still there.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { breakingChanges } = require('../scripts/compat');

const obj = (properties, extra = {}) => ({ type: 'object', properties, ...extra });
const str = { type: 'string' };

// The same schema with a forbidden property is not a breaking change, at the top and inside oneOf branches.
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: false }), obj({ a: str, b: false })), [], 'a property kept `false` is not removed');
const branches = { oneOf: [obj({ status: { const: 'verified' }, note: false }), obj({ status: { const: 'uncertain' }, check: false, checked_at: false })] };
assert.deepStrictEqual(breakingChanges('t', obj({ evidence: branches }), obj({ evidence: branches })), [], 'forbidden properties in oneOf branches are not removed');

// Lifting a ban only widens what is accepted.
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: false }), obj({ a: str })), [], 'dropping a `false` property breaks nobody');
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: false }), obj({ a: str, b: str })), [], 'allowing a forbidden property breaks nobody');

// The real breaks are still caught: a removed property, an allowed one now forbidden, a change below a forbidden sibling.
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: str }), obj({ a: str })), ['t : property "b" removed']);
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: str }), obj({ a: str, b: false })), ['t : property "b" removed'], 'forbidding an allowed property is a removal');
assert.deepStrictEqual(breakingChanges('t', obj({ a: str, b: false }), obj({ a: { type: 'number' }, b: false })), ['t .a: type "string" -> "number"']);

// The shipped ai.creation@1 schema compared with itself is clean.
const creation = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'contracts/ai/creation.v1.json'), 'utf8'));
assert.deepStrictEqual(breakingChanges('ai.creation', creation, structuredClone(creation)), [], 'ai.creation@1 compared with itself has no breaking change');

console.log('compat false properties: forbidden properties are kept, real removals still fail');
