'use strict';

// The compatibility gate (scripts/compat.js) and a property whose schema is the boolean false ("must not be sent",
// as ai.creation@1's evidence states use). The gate tested truthiness, so a forbidden property that is still there
// read as removed, and every run against v0.489.0 failed on an unchanged ai.creation@1. A forbidden property is
// listed, not missing; only a removal, or turning an allowed property into false, breaks anyone.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
// Requiring the old script ran the gate and could exit the process before a single assertion: that is no pass.
let done = false;
process.on('exit', (code) => { if (!done && code === 0) { console.error('compat-false-schema: exited before its checks ran'); process.exitCode = 1; } });
const { breaks } = require('../scripts/compat.js');

assert.equal(typeof breaks, 'function', 'scripts/compat.js exports breaks() when required, without running the gate');

const obj = (properties, extra = {}) => ({ type: 'object', properties, ...extra });
const str = { type: 'string' };

// The case that turned main red: ai.creation@1 against itself is no change at all.
const creation = JSON.parse(fs.readFileSync(path.join(__dirname, '../contracts/ai/creation.v1.json'), 'utf8'));
assert.deepEqual(breaks('ai.creation', creation, structuredClone(creation)), [], 'an unchanged schema with false properties has no breaking change');

// A forbidden property kept forbidden, dropped or allowed only widens what is accepted.
assert.deepEqual(breaks('x', obj({ a: str, note: false }), obj({ a: str, note: false })), [], 'kept false: no break');
assert.deepEqual(breaks('x', obj({ a: str, note: false }), obj({ a: str })), [], 'false dropped: no break');
assert.deepEqual(breaks('x', obj({ a: str, note: false }), obj({ a: str, note: str })), [], 'false allowed: no break');

// Forbidding a property that was allowed breaks a producer that sends it; a real removal is still caught.
assert.deepEqual(breaks('x', obj({ a: str, note: str }), obj({ a: str, note: false })), ['x : property "note" now forbidden']);
assert.deepEqual(breaks('x', obj({ a: str, note: str }), obj({ a: str })), ['x : property "note" removed']);

// The same holds inside oneOf branches, where ai.creation@1 uses it.
const states = (verified, uncertain) => ({ properties: { evidence: { oneOf: [obj(verified), obj(uncertain)] } } });
assert.deepEqual(breaks('x', states({ check: str, note: false }, { check: false }), states({ check: str, note: false }, { check: false })), []);
assert.deepEqual(breaks('x', states({ check: str }, { check: false }), states({ check: false }, { check: false })), ['x .evidence|0: property "check" now forbidden']);
assert.deepEqual(breaks('x', states({ check: str }, { note: str }), states({ check: str }, {})), ['x .evidence|1: property "note" removed']);

// The other rules are unchanged.
assert.deepEqual(breaks('x', obj({ a: str }), obj({ a: { type: 'number' } })), ['x .a: type "string" -> "number"']);
assert.deepEqual(breaks('x', obj({ a: str }), obj({ a: str }, { required: ['a'] })), ['x : "a" newly required']);

done = true;
console.log('compat false schemas: a forbidden property is listed, not removed; forbidding an allowed one breaks');
