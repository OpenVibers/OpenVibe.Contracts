'use strict';
// The compatibility gate (scripts/compat.js): a property declared `false` is forbidden, not removed.
const assert = require('node:assert/strict');
const path = require('node:path');
const { breaking } = require('../scripts/compat.js');

const creation = require(path.join(__dirname, '..', 'contracts', 'ai', 'creation.v1.json'));
assert.deepEqual(breaking('ai.creation', creation, structuredClone(creation)), [], 'an unchanged schema with forbidden properties is not a breaking change');

const obj = (properties, extra = {}) => ({ type: 'object', properties, ...extra });
assert.deepEqual(breaking('x', obj({ a: false }), obj({ a: false })), [], 'a forbidden property kept forbidden');
assert.deepEqual(breaking('x', obj({ a: false }), obj({})), [], 'dropping a forbidden property only widens');
assert.deepEqual(breaking('x', obj({ a: false }), obj({ a: { type: 'string' } })), [], 'allowing a forbidden property only widens');
assert.deepEqual(breaking('x', obj({ a: true }), obj({ a: true })), [], 'an any-value property kept');
assert.deepEqual(breaking('x', obj({ a: { type: 'string' } }), obj({ a: false })), ['x : property "a" now forbidden']);
assert.deepEqual(breaking('x', obj({ a: { type: 'string' } }), obj({})), ['x : property "a" removed']);
assert.deepEqual(breaking('x', obj({ a: { type: 'string' } }), obj({ a: { type: 'number' } })), ['x .a: type "string" -> "number"']);
assert.deepEqual(breaking('x', { oneOf: [obj({ n: false }), obj({ c: { type: 'string' } })] }, { oneOf: [obj({ n: false }), obj({})] }),
    ['x |1: property "c" removed'], 'oneOf variants are compared one by one');
console.log('compat gate: forbidden properties are judged, not reported as removed');
