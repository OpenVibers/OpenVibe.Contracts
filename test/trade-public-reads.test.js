'use strict';
/**
 * Trade's public addresses are in its OpenAPI document (owner ask trading-1227, P0.7), and an empty
 * public list says why in one shared pair of fields (P0.8, common.empty-reason@1).
 *
 * Before this, /openapi.json on openvibe.trade listed only the routes a token guards: none of the
 * addresses people and agents read without a sign-in (/api/v1/insiders, /signals, /congress/trades …).
 */
const assert = require('node:assert/strict');
const c = require('..');

const PUBLIC = {
    'trade.instrument.read': ['/api/v1/instruments', '/api/v1/instruments/{symbol}', '/api/v1/instruments/{symbol}/observations', '/api/v1/instruments/{symbol}/documents', '/api/v1/sources'],
    'trade.people.read': ['/api/v1/people', '/api/v1/people/movers', '/api/v1/people/{cik}', '/api/v1/insiders', '/api/v1/signals', '/api/v1/news'],
    'trade.congress.read': ['/api/v1/congress/trades', '/api/v1/congress/members', '/api/v1/congress/members/{id}', '/api/v1/congress/late', '/api/v1/congress/popular'],
    'trade.fund.read': ['/api/v1/funds', '/api/v1/funds/{cik}', '/api/v1/holders/{symbol}'],
    'trade.market.read': ['/api/v1/quotes', '/api/v1/quotes/{symbol}', '/api/v1/history/{symbol}', '/api/v1/games', '/api/v1/games/{game}', '/api/v1/games/{game}/{id}'],
    'trade.portfolio.read': ['/api/v1/portfolios/leaderboard', '/api/v1/portfolios/{id}'],
};

const doc = c.openapi.document('trade');
const trade = c.services.get('trade');
for (const [id, paths] of Object.entries(PUBLIC)) {
    const cap = c.capabilities.get(id);
    assert.ok(cap, `${id} is defined`);
    assert.deepEqual([cap.owner, cap.status, cap.visibility, cap.permissions, cap.outputSchema], ['trade', 'active', 'public', ['none'], 'trade.public-read-result@1'], `${id}: Trade's, active, public, open to anyone`);
    assert.ok(trade.capabilities.includes(id), `${id} is in Trade's service manifest`);
    for (const p of paths) {
        const op = doc.paths[p] && doc.paths[p].get;
        assert.ok(op, `GET ${p} is in Trade's OpenAPI document`);
        assert.ok(op['x-openvibe-capabilities'].includes(id), `GET ${p} names ${id}`);
        assert.ok(op.security.some((s) => Object.keys(s).length === 0), `GET ${p} says it needs no token`);
        assert.ok(!(op['x-openvibe-visibility'] || []).every((v) => v === 'internal'), `GET ${p} is not left out of /openapi.json as internal-only`);
    }
}
// The five check 9 of ov_check.py asks for, by name.
for (const p of ['/api/v1/insiders', '/api/v1/signals', '/api/v1/congress/trades', '/api/v1/funds', '/api/v1/portfolios/leaderboard']) assert.ok(doc.paths[p], `${p} is in the document`);

// The four words, in this order, for every site.
assert.deepEqual(c.schema('common.empty-reason@1').properties.empty_reason.enum, ['none_found', 'withheld', 'not_collected', 'stale']);
const ok = (id, v) => c.validate(id, v).valid;
const note = 'No price source OpenVibe uses lets it pass quotes on to programs.';
assert.equal(ok('common.empty-reason@1', { empty_reason: 'withheld', empty_note: note }), true);
assert.equal(ok('common.empty-reason@1', { empty_reason: 'withheld' }), false, 'a reason comes with its sentence');
assert.equal(ok('common.empty-reason@1', { empty_note: note }), false, 'a sentence comes with its reason');
assert.equal(ok('common.empty-reason@1', { empty_reason: 'unknown', empty_note: note }), false, 'only the four words');

const R = 'trade.public-read-result@1';
assert.equal(ok(R, { kind: 'crypto', data: [], empty_reason: 'withheld', empty_note: note, withheld: [note] }), true, 'withheld quotes: an empty list with its reason');
assert.equal(ok(R, { data: [] }), false, 'an empty list says why');
assert.equal(ok(R, { data: [{ symbol: 'AAPL' }] }), true, 'rows need no reason');
assert.equal(ok(R, { data: [{ symbol: 'AAPL' }], empty_reason: 'none_found', empty_note: 'Nothing found.' }), false, 'no reason next to rows');
assert.equal(ok(R, { cik: '0000320193', name: 'A person' }), true, 'one record');

// Not only data: each list answer Trade gives, in the shape its route answers today, says why it is empty.
const LISTS = {
    'GET /api/v1/history/{symbol}': [{ symbol: 'AAPL', range: '7d' }, 'points'],
    'GET /api/v1/instruments': [{ total: 0, disclaimer: 'Information only.' }, 'instruments'],
    'GET /api/v1/instruments/{symbol}/observations': [{ instrument: { symbol: 'AAPL' }, disclaimer: 'Information only.' }, 'observations'],
    'GET /api/v1/instruments/{symbol}/documents': [{ instrument: { symbol: 'AAPL' }, total: 0 }, 'documents'],
    'GET /api/v1/sources': [{ sync: {} }, 'sources'],
};
for (const [route, [rest, rows]] of Object.entries(LISTS)) {
    assert.equal(ok(R, { ...rest, [rows]: [] }), false, `${route}: an empty ${rows} list says why`);
    assert.equal(ok(R, { ...rest, [rows]: [], empty_reason: 'withheld', empty_note: note }), true, `${route}: an empty ${rows} list with its reason`);
    assert.equal(ok(R, { ...rest, [rows]: [{ key: 'x' }] }), true, `${route}: ${rows} with rows need no reason`);
    assert.equal(ok(R, { ...rest, [rows]: [{ key: 'x' }], empty_reason: 'none_found', empty_note: note }), false, `${route}: no reason next to ${rows}`);
}
// Each list is an array of rows: a string, a number, an object or an array of strings in its place is refused,
// with or without a reason next to it, and in the two records that carry such arrays as parts.
for (const rows of ['data', 'instruments', 'points', 'observations', 'documents', 'sources']) {
    for (const wrong of ['', 'AAPL', 0, {}, ['AAPL'], null]) {
        assert.equal(ok(R, { [rows]: wrong }), false, `${rows}: ${JSON.stringify(wrong)} is not a list of rows`);
        assert.equal(ok(R, { [rows]: wrong, empty_reason: 'withheld', empty_note: note }), false, `${rows}: ${JSON.stringify(wrong)} with a reason is not a list of rows`);
    }
}
for (const rows of ['observations', 'documents', 'sources']) assert.equal(ok(R, { instrument: { symbol: 'AAPL' }, observations: [], documents: [], documents_total: 0, sources: [], [rows]: 'AAPL' }), false, `an instrument page's ${rows} is a list`);
assert.equal(ok(R, { game: 'example', name: 'An item', range: '7d', points: 'AAPL', market: {} }), false, "a game item's points are a list");
// Two records carry such arrays as parts of themselves: an empty part is not an empty list.
assert.equal(ok(R, { instrument: { symbol: 'AAPL' }, aliases: [], observations: [], documents: [], documents_total: 0, sources: [], disclaimer: 'Information only.' }), true, 'an instrument page with nothing observed yet is one record');
assert.equal(ok(R, { game: 'example', name: 'An item', range: '7d', points: [], market: {} }), true, 'a game item with no price points yet is one record');

const responses = doc.paths['/api/v1/insiders'].get.responses;
assert.ok(JSON.stringify(responses).includes('trade.public-read-result.v1'), 'the document names the answer, with its empty_reason');
assert.ok(doc.components.schemas['common.empty-reason.v1'], 'and carries the shared empty-answer fields');
console.log(`trade public reads: ${Object.values(PUBLIC).flat().length} public addresses in Trade's OpenAPI document; empty_reason is one of four words`);
