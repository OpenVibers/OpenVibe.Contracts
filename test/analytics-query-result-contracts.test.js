'use strict';
/**
 * The cross-site analytics query answer (plan-analytics-1219.md, module 7): what /v1/analytics/query answers.
 *   node test/analytics-query-result-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ID = 'network.analytics-query-result@1';
const ROOT = path.join(__dirname, '..');
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.analytics-query-result', kind, name), 'utf8'));
const V = (value) => contracts.validate(ID, value).valid;

// the fixtures the repo checks
assert.equal(V(fixture('valid', 'answer.json')), true, 'a whole answer validates');
assert.equal(V(fixture('invalid', 'person-dimension.json')), false, 'no answer groups by a person');
assert.equal(V(fixture('invalid', 'negative-count.json')), false, 'a count is never negative');
assert.equal(V(fixture('invalid', 'unknown-measure.json')), false, 'a measure is one the query names');
assert.equal(V(fixture('invalid', 'no-totals.json')), false, 'an answer carries its totals');

// the smallest answer
assert.equal(V({ buckets: [], totals: {} }), true, 'an answer with nothing in it yet');
assert.equal(V({ buckets: [] }), false, 'an answer carries its totals');

// a row is a group and its measures
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: 12 } }], totals: { events: 12 } }), true, 'one row');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' } }], totals: {} }), false, 'a row carries its measures');
assert.equal(V({ buckets: [{ values: { events: 12 } }], totals: {} }), false, 'a row says what it is grouped by');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: 12 }, extra: 1 }], totals: {} }), false, 'a row carries nothing else');

// a hidden count is null, never a small number
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: null } }], totals: { events: null } }), true, 'a count under five is hidden');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: 4 } }], totals: { events: 4 } }), true, 'the schema allows a small count; hiding it is the answer service\'s job');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: 'many' } }], totals: {} }), false, 'a count is a number or nothing');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: { events: -1 } }], totals: {} }), false, 'a count is never negative');

// nothing about a person
for (const field of ['visitor', 'session', 'account', 'account_id', 'ip', 'email', 'subject']) {
    assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog', [field]: 'x' }, values: { events: 12 } }], totals: {} }), false, 'a row never names ' + field);
    assert.equal(V({ buckets: [], totals: { [field]: 12 } }), false, 'the totals never name ' + field);
}

// the measures the query names
for (const measure of ['events', 'views', 'visitors', 'sessions', 'errors', 'bytes', 'duration_ms']) {
    assert.equal(V({ buckets: [], totals: { [measure]: 12 } }), true, 'the measure ' + measure);
}
assert.equal(V({ buckets: [], totals: { prompts: 12 } }), false, 'a measure is one the query names');

// the group a row is
assert.equal(V({ buckets: [{ key: { day: '2026-12-19' }, values: {} }], totals: {} }), true, 'a day bucket');
assert.equal(V({ buckets: [{ key: { hour: '2026-12-19T08:00:00Z' }, values: {} }], totals: {} }), true, 'an hour bucket');
assert.equal(V({ buckets: [{ key: { day: 'yesterday' }, values: {} }], totals: {} }), false, 'a day is a day');
assert.equal(V({ buckets: [{ key: { status: 200 }, values: {} }], totals: {} }), true, 'a status bucket');
assert.equal(V({ buckets: [{ key: { status: 99 }, values: {} }], totals: {} }), false, 'a status is a status');
assert.equal(V({ buckets: [{ key: { kind: 'page' }, values: {} }], totals: {} }), true, 'a kind bucket');
assert.equal(V({ buckets: [{ key: { kind: 'letter' }, values: {} }], totals: {} }), false, 'a kind is one the collector names');
assert.equal(V({ buckets: [{ key: { client: 'agent' }, values: {} }], totals: {} }), true, 'a client bucket');
assert.equal(V({ buckets: [{ key: { client: 'robot' }, values: {} }], totals: {} }), false, 'a client is one the collector names');
assert.equal(V({ buckets: [{ key: { device: 'mobile' }, values: {} }], totals: {} }), true, 'a device bucket');
assert.equal(V({ buckets: [{ key: { device: 'fridge' }, values: {} }], totals: {} }), false, 'a device is one the collector names');

// the pages and the compared period
assert.equal(V({ buckets: [], totals: {}, next_cursor: 'eyJvIjoxMDB9' }), true, 'a cursor');
assert.equal(V({ buckets: [], totals: {}, next_cursor: 12 }), false, 'a cursor is a string');
assert.equal(V({ buckets: [], totals: {}, truncated: true }), true, 'the answer says it is cut short');
assert.equal(V({ buckets: [], totals: {}, truncated: 'yes' }), false, 'truncated is a yes or no');
assert.equal(V({ buckets: [], totals: {}, generated_at: '2026-12-20T08:00:00Z' }), true, 'when it was drawn');
assert.equal(V({ buckets: [], totals: {}, generated_at: 'yesterday' }), false, 'a moment is a moment');
assert.equal(V({ buckets: [], totals: {}, compare: { totals: { events: 12 } } }), true, 'the compared totals');
assert.equal(V({ buckets: [], totals: {}, compare: { totals: { events: 12 }, buckets: [{ key: { site: 'openvibe.blog' }, values: { events: 12 } }] } }), true, 'the compared rows');
assert.equal(V({ buckets: [], totals: {}, compare: { visitors: 12 } }), false, 'the compared period carries totals and rows');

console.log('analytics query result: all checks passed');
