'use strict';
/**
 * The cross-site analytics query request (plan-analytics-1219.md, module 7): what a query asks for -
 * metrics by dimensions over a time range, at a granularity. The answer is aggregates only: a query
 * cannot group by a person, and a count under five is hidden.
 *   node test/analytics-query-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ID = 'network.analytics-query-request@1';
const ROOT = path.join(__dirname, '..');
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.analytics-query-request', kind, name), 'utf8'));
const V = (value) => contracts.validate(ID, value).valid;
const without = (value, key) => { const copy = { ...value }; delete copy[key]; return copy; };

const query = {
    metrics: ['views', 'visitors'],
    dimensions: ['site', 'day'],
    filters: [{ field: 'client', op: 'in', value: ['browser', 'android'] }],
    range: { from: '2026-12-01', to: '2026-12-19', granularity: 'day' },
    compare: 'previous_period',
    timezone: 'Europe/Berlin',
    limit: 100
};
assert.equal(V(query), true, 'the request the API takes');
assert.equal(V({ metrics: ['events'], dimensions: [], range: { from: '2026-12-01T00:00:00Z', to: '2026-12-19T23:59:59Z', granularity: 'hour' } }), true, 'the smallest request: one metric, no grouping, an hour of a day');

// the fixtures the repo checks
assert.equal(V(fixture('valid', 'query.json')), true, 'the valid fixture');
assert.equal(V(fixture('invalid', 'person-dimension.json')), false, 'a query cannot group by a person');
assert.equal(V(fixture('invalid', 'no-metrics.json')), false, 'a query counts something');

// what the request must carry
assert.equal(V(without(query, 'metrics')), false, 'a query names what it counts');
assert.equal(V(without(query, 'dimensions')), false, 'a query says how it groups');
assert.equal(V(without(query, 'range')), false, 'a query says over which time');
assert.equal(V({ ...query, range: { from: '2026-12-01', to: '2026-12-19' } }), false, 'a range has a granularity');
assert.equal(V({ ...query, range: { from: '19-12-2026', to: '2026-12-19', granularity: 'day' } }), false, 'a range is a day or a UTC moment');
assert.equal(V({ ...query, range: { ...query.range, granularity: 'minute' } }), false, 'a bucket is an hour, a day, a week or a month');

// what it may count and group by
assert.equal(V({ ...query, metrics: ['clicks'] }), false, 'a metric is one the plan names');
assert.equal(V({ ...query, metrics: ['views', 'views'] }), false, 'a metric is counted once');
assert.equal(V({ ...query, dimensions: ['account'] }), false, 'an account is not a grouping');
assert.equal(V({ ...query, dimensions: ['visitor'] }), false, 'a visitor is not a grouping');
assert.equal(V({ ...query, dimensions: ['site', 'route', 'method', 'status', 'kind'] }), false, 'four groupings at most');

// the rows that count
assert.equal(V({ ...query, filters: [{ field: 'ip', op: 'eq', value: '1.2.3.4' }] }), false, 'a filter names a field the plan knows');
assert.equal(V({ ...query, filters: [{ field: 'site', op: 'matches', value: 'x' }] }), false, 'a filter compares with a known way');
assert.equal(V({ ...query, filters: [{ field: 'site', op: 'in', value: [] }] }), false, 'a list of values is not empty');

// and what it may not carry
assert.equal(V({ ...query, sql: 'select 1' }), false, 'no other field');
assert.equal(V({ ...query, limit: 5000 }), false, 'a page holds at most a thousand rows');
assert.equal(V({ ...query, timezone: 'Europe/Berlin!' }), false, 'a zone is a name the reader knows');

console.log('analytics query request: all checks passed');
