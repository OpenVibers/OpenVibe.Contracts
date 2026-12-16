'use strict';
// views.milestone@1 (Task 9): a creator's item passed 10, 100, 1,000 or 10,000 real people — Media produces it,
// Network consumes it; ref.creator is required and no viewer can be named.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const contracts = require('..');
const ROOT = path.join(__dirname, '..');
const valid = fs.readdirSync(path.join(ROOT, 'fixtures/views.milestone/valid')).filter((f) => f.endsWith('.json'));
assert.ok(valid.length >= 2, 'valid fixtures exist');
for (const f of valid) assert.equal(contracts.validate('views.milestone@1', require(`../fixtures/views.milestone/valid/${f}`)).valid, true, f);
for (const f of fs.readdirSync(path.join(ROOT, 'fixtures/views.milestone/invalid')).filter((x) => x.endsWith('.json')))
    assert.equal(contracts.validate('views.milestone@1', require(`../fixtures/views.milestone/invalid/${f}`)).valid, false, f);
const schema = contracts.schema('views.milestone@1');
assert.deepEqual([...schema.required].sort(), ['milestone', 'occurred_at', 'people', 'ref']);
assert.deepEqual(schema.properties.milestone.enum, [10, 100, 1000, 10000]);
assert.equal(schema.properties.ref.required.includes('creator'), true, 'creator is required');
assert.equal('viewer' in schema.properties, false, 'never names the viewers');
const media = contracts.services.get('media'), network = contracts.services.get('network');
assert.ok(media.eventsProduced.includes('views.milestone'), 'Media produces views.milestone');
assert.ok(network.eventsConsumed.includes('views.milestone'), 'Network consumes views.milestone');
const catalog = contracts.catalog.find((c) => c.id === 'views.milestone');
assert.deepEqual([catalog.owner, catalog.visibility, catalog.status], ['media', 'internal', 'active']);
console.log('views.milestone: ok');
