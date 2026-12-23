'use strict';
// Routes (plan routes 12-22, R1): choose where OpenVibe's outgoing connections leave from. A route names what a
// connection is for, the hosts and ports it may reach and an ordered pool of locations. The schemas carry the shapes;
// the rules they cannot say alone are held here: a caller never sees a location's node, a credential exists only
// with a location, a refusal is an answer (it pauses the route), and the words are only route, location and node.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const cap = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests', 'capabilities', `${id}.json`), 'utf8'));
const ok = (ref, v, label) => assert.ok(c.validate(ref, v).valid, `${label}: ${JSON.stringify(c.validate(ref, v).errors)}`);
const no = (ref, v, label) => assert.ok(!c.validate(ref, v).valid, label);

const SCHEMAS = ['network.route', 'network.route-caps', 'network.route-location', 'network.route-list-result',
    'network.route-open-request', 'network.route-open-result', 'network.route-health-request',
    'network.route-health-result', 'network.route-manage-request', 'network.route-location-list-result',
    'network.route.changed', 'network.route.refused'];
for (const id of SCHEMAS) {
    const entry = c.catalog.find((e) => e.id === id);
    assert.ok(entry && entry.owner === 'network' && entry.status === 'active', `${id} is in the catalog, owned by network`);
    // The fixtures: each valid one validates, each invalid one does not.
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(ROOT, 'fixtures', id, kind);
        const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
        assert.ok(files.length > 0, `${id} has ${kind} fixtures`);
        for (const f of files) {
            const v = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            (kind === 'valid' ? ok : no)(`${id}@1`, v, `${id} ${kind}/${f}`);
        }
    }
}

// The words are route, location and node, in anything a person reads.
const OTHER_WORD = new RegExp('pro' + 'x', 'i');
for (const id of SCHEMAS) assert.doesNotMatch(JSON.stringify(c.schema(`${id}@1`)), OTHER_WORD, `${id} says route, location or node`);
for (const id of ['network.routes.read', 'network.routes.use', 'network.routes.manage']) {
    assert.doesNotMatch(JSON.stringify(cap(id)), OTHER_WORD, `${id} says route, location or node`);
}

// The capabilities: read and use are public (a project's app may hold them), manage is never an app's.
assert.equal(cap('network.routes.read').visibility, 'public');
assert.equal(cap('network.routes.use').visibility, 'public');
assert.equal(cap('network.routes.use').sensitive, true, 'opening a connection acts outside OpenVibe');
assert.equal(cap('network.routes.manage').visibility, 'first-party');
assert.deepEqual(cap('network.routes.read').resourceConstraints, ['project'], 'an app reads its own project\'s routes');
assert.deepEqual(cap('network.routes.use').resourceConstraints, ['project'], 'an app opens its own project\'s routes');
assert.deepEqual(cap('network.routes.use').events, ['network.route.refused']);
assert.deepEqual(cap('network.routes.manage').events, ['network.route.changed']);
for (const id of ['network.routes.read', 'network.routes.use', 'network.routes.manage']) {
    assert.ok(c.capabilities.get(id), `${id} is a known capability`);
    for (const r of Object.keys(cap(id).routeSchemas || {})) assert.ok(cap(id).implementedBy.includes(r), `${id}: ${r} is implemented`);
}
assert.deepEqual(cap('network.routes.use').implementedBy, ['POST /api/v1/routes/:name/open', 'POST /api/v1/routes/:name/health']);
// Each admin operation declares its own body and answer: without one it falls back to the capability's
// (network.route-manage-request@1 in, network.route@1 out), so the location list would be declared a single route and a
// DELETE would take a whole route as its body.
const manage = cap('network.routes.manage');
for (const r of manage.implementedBy) assert.ok(manage.routeSchemas[r], `network.routes.manage: ${r} declares its own shape`);
for (const r of manage.implementedBy.filter((x) => /^(GET|DELETE) /.test(x))) {
    assert.equal(manage.routeSchemas[r].inputSchema, 'common.no-body@1', `${r} takes no body`);
}
const adminLoc = { id: 'ov-node-01', kind: 'node', node_id: 'lnk_01JFZ8Q7S9W2XK3M4N5P6R7T8V', label: 'official', region: 'eu-central' };
ok(manage.routeSchemas['GET /api/v1/admin/route-locations'].outputSchema, { locations: [adminLoc] }, 'the admin location list');
ok(manage.routeSchemas['DELETE /api/v1/admin/route-locations/:id'].outputSchema, adminLoc, 'a deleted location answers the location');
no(manage.routeSchemas['GET /api/v1/admin/route-locations'].outputSchema, { routes: [] }, 'the location list is not a route list');
assert.equal(c.catalog.find((e) => e.id === 'network.route-location-list-result').visibility, 'first-party', 'the node-bearing list is never public');
const network = c.services.manifests.find((m) => m.id === 'network');
for (const id of ['network.routes.read', 'network.routes.use', 'network.routes.manage']) assert.ok(network.capabilities.includes(id), `network serves ${id}`);
for (const e of ['network.route.changed', 'network.route.refused']) assert.ok(network.eventsProduced.includes(e), `network produces ${e}`);

// A caller sees a location as id, kind, label, region and state: never its node (the address and the person behind
// a community location stay hidden). Only the admin's location record carries node_id.
const route = c.schema('network.route@1');
assert.ok(!('node_id' in route.properties.pool.items.properties), 'a route\'s pool never names a node');
assert.equal(route.properties.pool.items.additionalProperties, false);
const open = c.schema('network.route-open-result@1');
assert.ok(!('node_id' in open.properties.location.properties), 'an open answer never names a node');
assert.equal(open.properties.location.additionalProperties, false);
assert.ok('node_id' in c.schema('network.route-location@1').properties, 'the admin view names the node');

// The credential: 256 random bits, only with a location, and never with direct or wait.
const loc = { id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central' };
const cred = 'A'.repeat(43);
const ses = 'ses_01JFZ8Q7S9W2XK3M4N5P6R7T8V';
ok('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: cred, expires_at: '2026-12-22T18:05:00Z' }, 'a location answer');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: 'short', expires_at: '2026-12-22T18:05:00Z' }, 'a short credential');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: cred }, 'a credential without an expiry');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'wait', session_id: ses, retry_after: 5 }, 'wait carries no session');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'wait' }, 'wait says when to ask again');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'retry-elsewhere' }, 'no mode goes around a refusal');
// direct and wait mean no location carries the connection: a direct answer names only the direct location, a wait
// answer none, and neither hands out a relay or an expiry to connect through.
const community = { id: 'ov-node-02', kind: 'node', label: 'community', region: 'eu-central' };
ok('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct', location: { id: 'direct', kind: 'direct', label: 'official', region: 'eu-central' } }, 'direct names the direct location');
ok('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct' }, 'direct alone');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct', location: community }, 'direct never names a node location');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'wait', retry_after: 5, location: community }, 'wait names no location');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct', relay_url: 'wss://n1.openvibe.link/r' }, 'direct carries no relay');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'wait', retry_after: 5, expires_at: '2026-12-22T18:05:00Z' }, 'wait carries no expiry');

// A refusal is an answer: the health report names it, the route carries the pause, and the event says it.
ok('network.route-health-request@1', { location: 'ov-node-01', outcome: 'refused', status: 401 }, 'a 401');
ok('network.route-health-request@1', { location: 'ov-node-01', outcome: 'refused', code: 'stopped' }, 'a stop');
assert.deepEqual(route.properties.paused.properties.code.enum, ['refused', 'banned', 'stopped', 'admin']);
assert.deepEqual(c.schema('network.route-health-request@1').properties.outcome.enum, ['ok', 'slow', 'failed', 'refused']);

// Only hosts, never addresses; ports 1 to 65535; a new route starts off.
no('network.route-open-request@1', { host: '192.168.1.1', port: 443 }, 'an address is not a host');
no('network.route-open-request@1', { host: 'localhost', port: 443 }, 'localhost is not a public host');
no('network.route-open-request@1', { host: 'twitch.tv', port: 70000 }, 'a port past 65535');
assert.equal(c.schema('network.route-manage-request@1').properties.enabled.default, false, 'a new route starts off');
for (const s of ['failover', 'rolling', 'nearest', 'sticky', 'spread']) {
    assert.ok(route.properties.strategy.enum.includes(s), `the ${s} strategy`);
}

console.log('routes: ok');
