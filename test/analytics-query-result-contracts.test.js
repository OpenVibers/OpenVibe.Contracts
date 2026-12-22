'use strict';
/**
 * The cross-site analytics query answer (plan-analytics-1219.md, module 7): what /v1/analytics/query answers.
 *   node test/analytics-query-result-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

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
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: 12 } }], totals: { events: 12 } }), true, 'one row');
assert.equal(V({ buckets: [{ key: { site: 'blog' } }], totals: {} }), false, 'a row carries its measures');
assert.equal(V({ buckets: [{ values: { events: 12 } }], totals: {} }), false, 'a row says what it is grouped by');
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: 12 }, extra: 1 }], totals: {} }), false, 'a row carries nothing else');

// a hidden count is null, never a small number
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: null } }], totals: { events: null } }), true, 'a count under five is hidden');
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: 4 } }], totals: { events: 4 } }), false, 'a small count is hidden, never published');
assert.equal(V({ buckets: [], totals: { events: 3.5 } }), false, 'a count is a whole number');
assert.equal(V({ buckets: [], totals: { events: 0 } }), false, 'a zero is hidden too');
assert.equal(V({ buckets: [], totals: { events: 5 } }), true, 'a count of five is published');
assert.equal(V({ buckets: [], totals: {} }), true, 'a measure the answer does not carry is left out');
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: 'many' } }], totals: {} }), false, 'a count is a number or nothing');
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: { events: -1 } }], totals: {} }), false, 'a count is never negative');

// the labels a row carries are canonical, never free text, and a label with no value is nothing
assert.equal(V({ buckets: [{ key: { route: '/w/:space/:slug' }, values: {} }], totals: {} }), true, 'a route template');
assert.equal(V({ buckets: [{ key: { route: '/' }, values: {} }], totals: {} }), true, 'the root path');
assert.equal(V({ buckets: [{ key: { route: '' }, values: {} }], totals: {} }), false, 'a route is a path');
assert.equal(V({ buckets: [{ key: { route: '/w/my space' }, values: {} }], totals: {} }), false, 'a route is not free text');
assert.equal(V({ buckets: [{ key: { route: null }, values: {} }], totals: {} }), true, 'a request with no route template');
assert.equal(V({ buckets: [{ key: { method: 'GET' }, values: {} }], totals: {} }), true, 'a method');
assert.equal(V({ buckets: [{ key: { method: 'M-SEARCH' }, values: {} }], totals: {} }), true, 'and the rarer ones');
assert.equal(V({ buckets: [{ key: { method: 'OTHER' }, values: {} }], totals: {} }), true, 'and the one the collector does not know');
assert.equal(V({ buckets: [{ key: { method: 'POST /admin' }, values: {} }], totals: {} }), false, 'a method is a name, not a request');
assert.equal(V({ buckets: [{ key: { country: 'DE' }, values: {} }], totals: {} }), true, 'a country by its code');
assert.equal(V({ buckets: [{ key: { country: 'Deutschland' }, values: {} }], totals: {} }), false, 'a country is its two-letter code');
assert.equal(V({ buckets: [{ key: { country: null }, values: {} }], totals: {} }), true, 'and nothing when the edge did not say');
assert.equal(V({ buckets: [{ key: { referrer: 'news.example' }, values: {} }], totals: {} }), true, 'a referrer host');
assert.equal(V({ buckets: [{ key: { referrer: 'https://news.example/post' }, values: {} }], totals: {} }), false, 'a referrer is a host, not a URL');
assert.equal(V({ buckets: [{ key: { referrer: null }, values: {} }], totals: {} }), true, 'and nothing when the visit came from nowhere');
assert.equal(V({ buckets: [{ key: { utm: 'launch' }, values: {} }], totals: {} }), true, 'a campaign');
assert.equal(V({ buckets: [{ key: { utm: 'summer 2026' }, values: {} }], totals: {} }), false, 'a campaign is one word');
assert.equal(V({ buckets: [{ key: { utm: null }, values: {} }], totals: {} }), true, 'and nothing when the visit came with none');
assert.equal(V({ buckets: [{ key: { site: 'openvibe.blog' }, values: {} }], totals: {} }), false, 'a site is its own id');

// a label never carries a person: no email address in a route, no account id in a route or a campaign, whatever
// the counts say; and a method and a country are the ones the store keeps
assert.equal(V({ buckets: [{ key: { route: '/users/alice@example.org' }, values: {} }], totals: {} }), false, 'a route never carries an email address');
assert.equal(V({ buckets: [{ key: { route: '/users/alice@example.org' }, values: { events: null } }], totals: { events: null } }), false, 'and not with every count hidden');
assert.equal(V({ buckets: [{ key: { route: '/u/alice+news@mail.example.co.uk/edit' }, values: {} }], totals: {} }), false, 'nor an address with a plus and a subdomain');
assert.equal(V({ buckets: [{ key: { route: '/pkg/:name@1.2.3' }, values: {} }], totals: {} }), true, 'a version after an at sign is not an address');
assert.equal(V({ buckets: [{ key: { route: '/@alice' }, values: {} }], totals: {} }), true, 'a handle route is a route');
assert.equal(V({ buckets: [{ key: { route: '/@:username' }, values: {} }], totals: {} }), true, 'and so is its template');
assert.equal(V({ buckets: [{ key: { route: '/users/usr_01ARZ3NDEKTSV4RRFFQ69G5FAV' }, values: {} }], totals: {} }), false, 'a route never carries an account id');
assert.equal(V({ buckets: [{ key: { utm: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV' }, values: {} }], totals: {} }), false, 'a campaign is never an account id');
assert.equal(V({ buckets: [{ key: { utm: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV' }, values: { events: null } }], totals: { events: null } }), false, 'and not with every count hidden');
assert.equal(V({ buckets: [{ key: { utm: 'usr_launch' }, values: {} }], totals: {} }), true, 'a word that only starts like an account is a campaign');
assert.equal(V({ buckets: [{ key: { method: 'ALICE' }, values: {} }], totals: {} }), false, 'a method is one the collector knows');
assert.equal(V({ buckets: [{ key: { country: 'XX' }, values: {} }], totals: {} }), false, 'the unknown country is not a country');

// the rows are bounded: as many as the query's limit asks for, a thousand at most
const row = { key: { site: 'blog' }, values: { events: 12 } };
assert.equal(V({ buckets: new Array(1000).fill(row), totals: { events: 12 } }), true, 'a thousand rows are fine');
assert.equal(V({ buckets: new Array(1001).fill(row), totals: { events: 12 } }), false, 'a thousand rows at most');

// the periods: a day or an hour, and the ones that are still running
assert.equal(V({ buckets: [{ key: { week: '2026-W51' }, values: {} }], totals: {} }), false, 'a week is not a period this answer carries');
assert.equal(V({ buckets: [], totals: {}, in_progress: 'day' }), true, 'the day is still running');
assert.equal(V({ buckets: [], totals: {}, in_progress: 'hour' }), true, 'and the hour with it');
assert.equal(V({ buckets: [], totals: {}, in_progress: 'week' }), false, 'a period that is not carried');
assert.equal(V({ buckets: [], totals: {}, in_progress: ['day'] }), false, 'the period is one, not a list');
assert.equal(V({ buckets: [], totals: {}, in_progress: true }), false, 'and it says which one');

// nothing about a person
for (const field of ['visitor', 'session', 'account', 'account_id', 'ip', 'email', 'subject']) {
    assert.equal(V({ buckets: [{ key: { site: 'blog', [field]: 'x' }, values: { events: 12 } }], totals: {} }), false, 'a row never names ' + field);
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
assert.equal(V({ buckets: [], totals: {}, compare: { totals: { events: 12 }, buckets: [{ key: { site: 'blog' }, values: { events: 12 } }] } }), true, 'the compared rows');
assert.equal(V({ buckets: [], totals: {}, compare: { visitors: 12 } }), false, 'the compared period carries totals and rows');

// day-hour-compare-consistency: a period is a real canonical UTC period, and an answer has one granularity - its
// rows, the compared rows and the running period are all days or all hours (Network's engine: server/analytics/query.js
// keys every row by the query's granularity and names that granularity as in_progress)
const dayRow = (day, site = 'blog') => ({ key: { day, site }, values: { events: 12 } });
const hourRow = (hour, site = 'blog') => ({ key: { hour, site }, values: { events: 12 } });
const one = (bucket) => ({ buckets: [bucket], totals: {} });
for (const day of ['2026-12-19', '2026-01-31', '2026-02-28', '2024-02-29', '2000-02-29', '2026-04-30', '2026-12-31']) {
    assert.equal(V(one(dayRow(day))), true, `${day} is a day`);
}
for (const day of ['2026-13-01', '2026-00-10', '2026-12-00', '2026-12-32', '2026-02-29', '2026-02-30', '1900-02-29',
    '2026-04-31', '2026-06-31', '2026-09-31', '2026-11-31', '2026-1-19', '2026-12-19T00:00:00Z', '2026-12-19 ']) {
    assert.equal(V(one(dayRow(day))), false, `${day} is not a day`);
}
for (const hour of ['2026-12-19T00:00:00Z', '2026-12-19T23:00:00Z', '2024-02-29T12:00:00Z']) {
    assert.equal(V(one(hourRow(hour))), true, `${hour} is an hour`);
}
for (const hour of ['2026-12-19T24:00:00Z', '2026-12-19T99:00:00Z', '2026-02-30T08:00:00Z', '2026-13-01T08:00:00Z',
    '2026-12-19T08:30:00Z', '2026-12-19T08:00:59Z', '2026-12-19T08:00:00.000Z', '2026-12-19T08:00:00+01:00',
    '2026-12-19T08:00:00', '2026-12-19']) {
    assert.equal(V(one(hourRow(hour))), false, `${hour} is not a canonical UTC hour`);
}
for (const at of ['2026-12-20T08:00:00.123Z', '2024-02-29T23:59:59Z']) {
    assert.equal(V({ buckets: [], totals: {}, generated_at: at }), true, `${at} is a moment`);
}
for (const at of ['2026-02-30T08:00:00Z', '2026-12-20T24:00:00Z', '2026-12-20T08:60:00Z', '2026-12-20T08:00:60Z', '2026-12-20T08:00:00+01:00']) {
    assert.equal(V({ buckets: [], totals: {}, generated_at: at }), false, `${at} is not a UTC moment that exists`);
}
// one granularity per row
assert.equal(V(one({ key: { day: '2026-12-19', hour: '2026-12-19T08:00:00Z' }, values: {} })), false, 'a row is a day or an hour, never both');
// one granularity across the rows
assert.equal(V({ buckets: [dayRow('2026-12-18'), dayRow('2026-12-19')], totals: {} }), true, 'day rows');
assert.equal(V({ buckets: [hourRow('2026-12-19T07:00:00Z'), hourRow('2026-12-19T08:00:00Z')], totals: {} }), true, 'hour rows');
assert.equal(V({ buckets: [dayRow('2026-12-19'), hourRow('2026-12-19T08:00:00Z')], totals: {} }), false, 'a day row and an hour row in one answer');
assert.equal(V({ buckets: [dayRow('2026-12-19'), { key: { site: 'chat' }, values: {} }], totals: {} }), false, 'a day row and a row with no period');
assert.equal(V({ buckets: [hourRow('2026-12-19T08:00:00Z'), { key: { site: 'chat' }, values: {} }], totals: {} }), false, 'an hour row and a row with no period');
// the compared rows have the answer's granularity
const withCompare = (rows, compared, extra = {}) => ({ buckets: rows, totals: {}, compare: { totals: {}, buckets: compared }, ...extra });
assert.equal(V(withCompare([dayRow('2026-12-19')], [dayRow('2026-12-18')])), true, 'days compared with days');
assert.equal(V(withCompare([hourRow('2026-12-19T08:00:00Z')], [hourRow('2026-12-19T07:00:00Z')])), true, 'hours compared with hours');
assert.equal(V(withCompare([dayRow('2026-12-19')], [hourRow('2026-12-18T08:00:00Z')])), false, 'days compared with hours');
assert.equal(V(withCompare([hourRow('2026-12-19T08:00:00Z')], [dayRow('2026-12-18')])), false, 'hours compared with days');
assert.equal(V(withCompare([], [dayRow('2026-12-18'), hourRow('2026-12-18T08:00:00Z')])), false, 'compared rows of both periods');
assert.equal(V(withCompare([dayRow('2026-12-19')], [{ key: { site: 'blog' }, values: {} }])), false, 'days compared with rows that have no period');
// the running period is the answer's granularity
assert.equal(V({ buckets: [dayRow('2026-12-19')], totals: {}, in_progress: 'day' }), true, 'a day answer with the day running');
assert.equal(V({ buckets: [hourRow('2026-12-19T08:00:00Z')], totals: {}, in_progress: 'hour' }), true, 'an hour answer with the hour running');
assert.equal(V({ buckets: [dayRow('2026-12-19')], totals: {}, in_progress: 'hour' }), false, 'a day answer cannot have the hour running');
assert.equal(V({ buckets: [hourRow('2026-12-19T08:00:00Z')], totals: {}, in_progress: 'day' }), false, 'an hour answer cannot have the day running');
assert.equal(V(withCompare([], [hourRow('2026-12-18T08:00:00Z')], { in_progress: 'day' })), false, 'nor can its compared hours');
assert.equal(V(withCompare([], [dayRow('2026-12-18')], { in_progress: 'day' })), true, 'an empty page compared with days, the day running');
assert.equal(V({ buckets: [{ key: { site: 'blog' }, values: {} }], totals: {}, in_progress: 'day' }), false, 'a running day names rows that are days');

// the fixtures that say so
for (const name of ['small-count', 'fractional-count', 'free-text-route', 'free-text-country', 'bad-method', 'email-route', 'account-campaign', 'impossible-day', 'mixed-granularity']) {
    assert.equal(V(fixture('invalid', `${name}.json`)), false, `the invalid fixture ${name}`);
}

// the published bundle carries the same contract: a consumer that reads the generated schema must
// refuse the same answers, or the bundle and the schema would answer differently.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
const bundleAjv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
addFormats(bundleAjv);
const bundled = bundleAjv.compile(bundle.contracts['network.analytics-query-result'].schema);
const B = (value) => bundled(value) === true;
assert.equal(B(fixture('valid', 'answer.json')), true, 'the bundle takes the valid fixture');
for (const name of ['negative-count', 'person-dimension', 'unknown-measure', 'no-totals', 'small-count', 'fractional-count', 'free-text-route', 'free-text-country', 'bad-method', 'email-route', 'account-campaign', 'impossible-day', 'mixed-granularity']) {
    assert.equal(B(fixture('invalid', `${name}.json`)), false, `the bundle refuses ${name}`);
}

console.log('analytics query result: all checks passed');
