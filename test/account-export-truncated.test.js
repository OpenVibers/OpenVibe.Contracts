'use strict';
// network.account-export@1 services[].truncated: the person's page can tell a service that did not answer, a file
// cut at the service's row limit and a complete part apart, and exports built before the field stay valid.
const assert = require('node:assert/strict');
const { validate } = require('..');
const legacy = require('../fixtures/network.account-export/valid/partial.json');
const example = require('../fixtures/network.account-export/valid/three-states.json');
const ref = 'network.account-export@1';

function check(value, valid, label) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
}
function withService(service) {
    const body = structuredClone(example);
    body.services = [service];
    return body;
}

check(legacy, true, 'an export built before the field');
assert.ok(legacy.services.every((s) => !Object.hasOwn(s, 'truncated')));
check(example, true, 'missing, cut and complete services side by side');
const [cut, whole, missing] = example.services;
assert.deepEqual([cut.status, cut.truncated], ['received', ['rsvps.json']]);
assert.deepEqual([whole.status, whole.truncated], ['received', []]);
assert.equal(missing.status, 'missing');
assert.ok(!Object.hasOwn(missing, 'truncated'));

check(withService({ service: 'reviews', status: 'missing', truncated: [] }), false, 'a missing service cannot report cut files');
check(withService({ service: 'reviews', status: 'waiting', truncated: ['reviews.json'] }), false, 'a waiting service cannot report cut files');
check(withService({ service: 'events', status: 'received', files: 2, truncated: ['a.json', 'a.json'] }), false, 'each cut file is named once');
check(withService({ service: 'events', status: 'received', files: 2, truncated: ['x'.repeat(65)] }), false, 'a file name is at most 64 characters');
check(withService({ service: 'events', status: 'received', files: 2, truncated: 'rsvps.json' }), false, 'the cut files are a list');
check(withService({ service: 'events', status: 'received', files: 2, truncated: Array.from({ length: 65 }, (_, i) => `f${i}.json`) }), false, 'at most 64 cut files');
check(withService({ service: 'events', status: 'received', files: 2, cut: true }), false, 'no other new field');

console.log('account-export-truncated: ok');
