'use strict';
/**
 * sources.watchlist.write: the one capability that replaces the list of companies OpenVibe.Sources watches on SEC
 * (PUT /api/v1/sources/:key/watchlist, OpenVibe.Sources #581). Before it, that address asked for
 * sources.source.manage, which also creates, changes, fetches and deletes any source; OpenVibe.Trade (#650,
 * server/domain/sec-watch.js) sends its list and must hold only this.
 */
const assert = require('node:assert/strict');
const c = require('..');

const ROUTE = 'PUT /api/v1/sources/:key/watchlist';
const cap = c.capabilities.get('sources.watchlist.write');
assert.ok(cap, 'sources.watchlist.write is registered');
assert.deepEqual([cap.owner, cap.status, cap.visibility], ['sources', 'active', 'internal'],
    'Sources owns it; internal, so it is granted to services only, never a person, an app or a key (ADR-003)');
assert.deepEqual(cap.implementedBy, [ROUTE], 'it covers exactly the watchlist PUT and nothing else');
assert.deepEqual(cap.permissions, ['sources:watchlist:write']);
assert.deepEqual(cap.events, []);
assert.equal(cap.inputSchema, 'sources.watchlist-write-request@1');
assert.equal(cap.outputSchema, 'sources.watchlist-write-result@1');
assert.ok(c.services.get('sources').capabilities.includes('sources.watchlist.write'), 'the Sources service manifest lists it');

// No other capability names the address, and none of Sources' others changed scope.
const routeOwners = c.capabilities.manifests.filter((m) => (m.implementedBy || []).some((r) => /\/watchlist$/.test(r) && /\/sources\//.test(r)));
assert.deepEqual(routeOwners.map((m) => m.id), ['sources.watchlist.write'], 'only sources.watchlist.write names a Sources watchlist route');
assert.deepEqual(c.capabilities.get('sources.source.manage').implementedBy, [
    'POST /api/v1/sources', 'PATCH|DELETE /api/v1/sources/:key', 'POST /api/v1/sources/:key/fetch',
    'POST /api/v1/sources/:key/items', 'DELETE /api/v1/items/:id',
], 'sources.source.manage keeps its routes');

// The narrow grant opens the list and nothing else; Sources' other grants do not imply it.
const allowed = (grants, id) => c.capabilities.check({ cap: grants }, id).allowed;
assert.equal(allowed(['sources.watchlist.write'], 'sources.watchlist.write'), true, 'the grant passes');
for (const other of ['sources.source.manage', 'sources.source.read', 'sources.item.read', 'sources.config.manage']) {
    assert.equal(allowed(['sources.watchlist.write'], other), false, `the watchlist grant does not carry ${other}`);
}
assert.equal(allowed(['sources.source.read', 'sources.item.read'], 'sources.watchlist.write'), false, 'reading Sources does not write the list');
assert.equal(allowed(['trade.*'], 'sources.watchlist.write'), false, "Trade's own family grant does not reach it");

// The body: what Sources' parseList accepts (server/sec-submissions.js): at most 500, a CIK as a positive number or
// 1-10 digits with an optional CIK in any case, spaces trimmed, repeats allowed (Sources drops them).
const body = (ciks) => c.validate('sources.watchlist-write-request@1', { ciks }).valid;
assert.equal(body(['0000320193', 'CIK0001652044', 'cik789019', ' 1045810 ', 320193, 320193]), true, 'every form Sources reads fits');
assert.equal(body([]), true, 'an empty list fits (no company watched)');
assert.equal(body(Array.from({ length: 500 }, (_, i) => i + 1)), true, '500 companies fit');
assert.equal(body(Array.from({ length: 501 }, (_, i) => i + 1)), false, '501 companies are refused (422 sources.bad_watchlist)');
for (const bad of ['AAPL', '00000320193', '0', '0000000000', 'CIK', 'CIK 320193', '320193x', '', 0, -5, 1.5, 10000000000, null, true]) {
    assert.equal(body([bad]), false, `${JSON.stringify(bad)} is not a CIK`);
}
assert.equal(c.validate('sources.watchlist-write-request@1', { cik: '0000320193' }).valid, false, 'ciks is required');
assert.equal(c.validate('sources.watchlist-write-request@1', { ciks: ['0000320193'], enabled: true }).valid, false,
    'the body carries only the list, never a source field');

// The answer: the list now in force, always a service's, each CIK as 10 digits once.
const answer = (w) => c.validate('sources.watchlist-write-result@1', { watchlist: w }).valid;
const stored = { origin: 'service', set_by: 'svc_trade', set_at: '2026-12-28T10:00:00.000Z', ciks: ['0000320193', '0001652044'] };
assert.equal(answer(stored), true, 'the stored list fits');
assert.equal(answer({ ...stored, set_by: null }), true, 'set_by may be null');
assert.equal(answer({ ...stored, origin: 'seed' }), false, 'a PUT never answers the seed');
assert.equal(answer({ ...stored, ciks: ['320193'] }), false, 'answered CIKs are 10 digits');
assert.equal(answer({ ...stored, ciks: ['0000320193', '0000320193'] }), false, 'answered CIKs are unique');
assert.equal(answer({ ...stored, ciks: Array.from({ length: 501 }, (_, i) => String(i + 1).padStart(10, '0')) }), false, 'at most 500');

console.log('sources-watchlist-write: sources.watchlist.write covers only PUT /api/v1/sources/:key/watchlist, for services');
