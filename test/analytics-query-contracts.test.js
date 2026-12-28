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
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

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
assert.equal(V({ ...query, range: { ...query.range, granularity: 'minute' } }), false, 'a bucket is an hour or a day');
assert.equal(V({ ...query, range: { ...query.range, granularity: 'week' } }), false, 'the week is not a bucket the answer carries yet');
assert.equal(V({ ...query, range: { ...query.range, granularity: 'month' } }), false, 'and the month is not either');
assert.equal(V({ ...query, range: { ...query.range, granularity: 'hour' } }), true, 'an hour is');
assert.equal(V({ ...query, range: { ...query.range, granularity: 'day' } }), true, 'and a day is');

// what it may count and group by
assert.equal(V({ ...query, metrics: ['clicks'] }), false, 'a metric is one the plan names');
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

// what the SDK refuses (the SDK's own request check): a scalar for in and not_in, a list for the
// single-value operators, the same measure or grouping twice, and an empty cursor.
assert.equal(V({ ...query, filters: [{ field: 'client', op: 'in', value: 'browser' }] }), false, 'in compares with a list');
assert.equal(V({ ...query, filters: [{ field: 'client', op: 'not_in', value: 'browser' }] }), false, 'not_in compares with a list');
assert.equal(V({ ...query, filters: [{ field: 'site', op: 'eq', value: ['a', 'b'] }] }), false, 'eq compares with one value');
assert.equal(V({ ...query, filters: [{ field: 'site', op: 'contains', value: ['a'] }] }), false, 'contains compares with one value');
assert.equal(V({ ...query, metrics: ['views', 'views'] }), false, 'the same measure twice is one measure');
assert.equal(V({ ...query, dimensions: ['site', 'site'] }), false, 'the same grouping twice is one grouping');
assert.equal(V({ ...query, cursor: '' }), false, 'an empty cursor is no page');
assert.equal(V({ ...query, cursor: 'a'.repeat(301) }), false, 'a cursor is at most 300 characters');

// the zone the reader's day starts in: the spelling of a real IANA name (which names are real is the
// service's check, the platform's own list), and the bounds a real day and hour have.
assert.equal(V({ ...query, timezone: 'America/Indiana/Indianapolis' }), true, 'a zone with three parts is a zone');
assert.equal(V({ ...query, timezone: 'America/Port-au-Prince' }), true, 'a zone with a hyphen is a zone');
assert.equal(V({ ...query, timezone: 'Etc/GMT+5' }), true, 'a zone with a number is a zone');
assert.equal(V({ ...query, timezone: 'Japan' }), true, 'a one-name zone the platform knows is a zone');
assert.equal(V({ ...query, timezone: 'EST5EDT' }), true, 'a one-name zone with a number is a zone');
assert.equal(V({ ...query, timezone: 'Not A Zone' }), false, 'a zone is one name, not two words');
assert.equal(V({ ...query, timezone: 'Europe//Berlin' }), false, 'a zone has no empty part');
assert.equal(V({ ...query, range: { ...query.range, from: '2026-02-30' } }), false, 'a day that does not exist');
assert.equal(V({ ...query, range: { ...query.range, from: '2026-13-01' } }), false, 'a month that does not exist');
assert.equal(V({ ...query, range: { ...query.range, from: '2026-12-01T24:00:00Z' } }), false, 'an hour that does not exist');
assert.equal(V({ ...query, range: { ...query.range, from: '2026-12-01T00:00:00.123Z' } }), true, 'a moment with milliseconds is a moment');
assert.equal(V({ ...query, range: { ...query.range, from: '2026-12-01T00:00:00+02:00' } }), false, 'a moment is in UTC');

// seconds-boundary: a second is 00 to 59, a fraction allowed. The SDK reads a moment with Date.parse, which
// has no leap second, so 23:59:60 is refused there; the contract refuses it too, at either end of the range.
const SECONDS_REFUSED = ['2026-12-01T23:59:60Z', '2026-12-31T23:59:60Z', '2026-06-30T23:59:60.5Z', '2026-12-01T12:00:60Z', '2026-12-01T23:59:61Z', '2026-12-01T23:60:00Z'];
const SECONDS_TAKEN = ['2026-12-01T23:59:59Z', '2026-12-01T23:59:59.999Z', '2026-12-01T23:59:59.9995Z', '2026-12-01T00:00:00Z', '2026-12-01T00:00:00.5Z', '2026-12-01T12:34:56Z'];
for (const at of SECONDS_REFUSED) {
    assert.equal(V({ ...query, range: { ...query.range, from: at } }), false, `a range does not start at ${at}`);
    assert.equal(V({ ...query, range: { ...query.range, from: '2026-11-01', to: at } }), false, `a range does not end at ${at}`);
}
for (const at of SECONDS_TAKEN) {
    assert.equal(V({ ...query, range: { ...query.range, from: at } }), true, `a range starts at ${at}`);
    assert.equal(V({ ...query, range: { ...query.range, from: '2026-11-01', to: at } }), true, `a range ends at ${at}`);
}

// and the fixtures that say so
const REFUSED = ['scalar-for-in', 'list-for-eq', 'duplicate-metric', 'duplicate-dimension', 'empty-cursor', 'impossible-day', 'hour-24', 'leap-second', 'offset-date-time', 'week-granularity'];
for (const name of REFUSED) {
    assert.equal(V(fixture('invalid', `${name}.json`)), false, `the invalid fixture ${name}`);
}

// the published bundle carries the same contract: a consumer that reads the generated schema must
// refuse the same requests, or the bundle and the schema would answer differently.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
const bundleAjv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
addFormats(bundleAjv);
const bundled = bundleAjv.compile(bundle.contracts['network.analytics-query-request'].schema);
const B = (value) => bundled(value) === true;
assert.equal(B(query), true, 'the bundle takes the request the API takes');
assert.equal(B(fixture('valid', 'query.json')), true, 'the bundle takes the valid fixture');
for (const name of REFUSED) {
    assert.equal(B(fixture('invalid', `${name}.json`)), false, `the bundle refuses ${name}`);
}
for (const at of SECONDS_REFUSED) {
    assert.equal(B({ ...query, range: { ...query.range, from: at } }), false, `the bundle refuses a range that starts at ${at}`);
    assert.equal(B({ ...query, range: { ...query.range, from: '2026-11-01', to: at } }), false, `the bundle refuses a range that ends at ${at}`);
}
for (const at of SECONDS_TAKEN) {
    assert.equal(B({ ...query, range: { ...query.range, from: at } }), true, `the bundle takes a range that starts at ${at}`);
}

console.log('analytics query request: all checks passed');
