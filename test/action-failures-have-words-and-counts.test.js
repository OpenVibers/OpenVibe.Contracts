'use strict';
const assert = require('node:assert/strict');
const contracts = require('..');
const codes = require('../manifests/ai-run-error-codes.v1.json').codes;
const item = require('../fixtures/common.action-item/valid/grouped-failure.json');
const fits = value => contracts.validate('common.action-item@1', value).valid;
assert.ok(fits(item));
assert.ok(!fits({ ...item, failure_count: 0 }));
assert.ok(!fits({ ...item, origin: 'unknown' }));
assert.ok(!fits({ ...item, failures: [{ ...item.failures[0], href: 'http://private.test' }] }));
assert.ok(contracts.validate('common.action-list-result@1', { items: Array.from({ length: 1000 }, () => item) }).valid, 'grouping sees the retained history before the display limit');
assert.ok(!contracts.validate('common.action-list-result@1', { items: Array.from({ length: 1001 }, () => item) }).valid);
for (const [code, entry] of Object.entries(codes)) {
    assert.match(code, /^[a-z][a-z0-9_.]+$/);
    assert.ok(entry.words && entry.next && entry.action, code);
    assert.ok(fits({ ...item, run_error: { code, ...entry } }), code);
}
for (const code of ['ai.resting', 'ai.allowance_spent', 'ai.model_not_found', 'ai.routing_unavailable', 'ai.model_unavailable', 'output.empty', 'output.invalid']) assert.ok(codes[code], code);
console.log(`${Object.keys(codes).length} AI errors have words; failure provenance and grouped history validate`);
