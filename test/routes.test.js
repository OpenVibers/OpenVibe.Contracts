'use strict';
// Routes (plan routes 12-22, R1): choose where OpenVibe's outgoing connections leave from. A route names what a
// connection is for, the hosts and ports it may reach and an ordered pool of locations. The schemas carry the shapes;
// the rules they cannot say alone are held here: a caller never sees a location's node, a credential exists only
// with a location, a refusal is an answer (it pauses the route and says why), and the words are only route, location
// and node. Nothing serves them yet, so every one is planned. The shapes fit what openvibe-sdk/routes (SDK #426) sends
// and reads, held below with the exact objects it builds.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const cap = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests', 'capabilities', `${id}.json`), 'utf8'));
const ok = (ref, v, label) => assert.ok(c.validate(ref, v).valid, `${label}: ${JSON.stringify(c.validate(ref, v).errors)}`);
const no = (ref, v, label) => assert.ok(!c.validate(ref, v).valid, label);

const SCHEMAS = ['network.route', 'network.route-caps', 'network.route-location', 'network.route-location-record', 'network.route-list-result',
    'network.route-open-request', 'network.route-open-result', 'network.route-health-request',
    'network.route-health-result', 'network.route-manage-request', 'network.route-location-list-result',
    'network.route-result', 'network.route.changed', 'network.route.refused'];
for (const id of SCHEMAS) {
    const entry = c.catalog.find((e) => e.id === id);
    assert.ok(entry && entry.owner === 'network' && entry.status === 'planned', `${id} is in the catalog, owned by network, planned`);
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
assert.deepEqual(cap('network.routes.use').events, ['network.route.refused', 'network.route.changed'], 'a refusal pauses the route, which is a change');
assert.deepEqual(cap('network.routes.manage').events, ['network.route.changed']);
for (const id of ['network.routes.read', 'network.routes.use', 'network.routes.manage']) {
    assert.ok(c.capabilities.get(id), `${id} is a known capability`);
    assert.equal(cap(id).status, 'planned', `${id} is planned: nothing serves it yet`);
    assert.match(cap(id).description, /^PLANNED /, `${id} says it is planned first`);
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
// Every location Network answers carries its revision: the admin sends it back in the next PUT (a stale one is 412),
// so a list or a PUT answer without it would leave the admin nothing safe to drain or switch with. Only a create
// (the PUT body for a new location) leaves it out.
const adminLoc = { id: 'ov-node-01', kind: 'node', node_id: 'lnk_01JFZ8Q7S9W2XK3M4N5P6R7T8V', label: 'official', region: 'eu-central', enabled: true, revision: 4 };
const unrevised = (({ revision, ...x }) => x)(adminLoc);
ok(manage.routeSchemas['GET /api/v1/admin/route-locations'].outputSchema, { locations: [adminLoc] }, 'the admin location list');
ok(manage.routeSchemas['DELETE /api/v1/admin/route-locations/:id'].outputSchema, adminLoc, 'a deleted location answers the location');
ok(manage.routeSchemas['PUT /api/v1/admin/route-locations/:id'].outputSchema, adminLoc, 'a PUT answers the location');
no(manage.routeSchemas['GET /api/v1/admin/route-locations'].outputSchema, { locations: [unrevised] }, 'a listed location names its revision');
no(manage.routeSchemas['PUT /api/v1/admin/route-locations/:id'].outputSchema, unrevised, 'a PUT answer names the new revision');
no(manage.routeSchemas['DELETE /api/v1/admin/route-locations/:id'].outputSchema, unrevised, 'a DELETE answer names the revision');
ok(manage.routeSchemas['PUT /api/v1/admin/route-locations/:id'].inputSchema, unrevised, 'a create names no revision');
assert.equal(c.catalog.find((e) => e.id === 'network.route-location-record').visibility, 'first-party', 'the node-bearing record is never public');
no(manage.routeSchemas['GET /api/v1/admin/route-locations'].outputSchema, { routes: [] }, 'the location list is not a route list');
assert.equal(c.catalog.find((e) => e.id === 'network.route-location-list-result').visibility, 'first-party', 'the node-bearing list is never public');
const network = c.services.manifests.find((m) => m.id === 'network');
for (const id of ['network.routes.read', 'network.routes.use', 'network.routes.manage']) assert.ok(!network.capabilities.includes(id), `network does not serve ${id} yet`);
for (const e of ['network.route.changed', 'network.route.refused']) assert.ok(network.eventsProduced.includes(e), `network produces ${e}`);

// A caller sees a location as id, kind, label, region and state: never its node (the address and the person behind
// a community location stay hidden). Only the admin's location record carries node_id.
const route = c.schema('network.route@1');
assert.ok(!('node_id' in route.properties.locations.items.properties), 'a route\'s locations never name a node');
assert.equal(route.properties.locations.items.additionalProperties, false);
const open = c.schema('network.route-open-result@1');
assert.ok(!('node_id' in open.properties.location.properties), 'an open answer never names a node');
assert.equal(open.properties.location.additionalProperties, false);
assert.ok('node_id' in c.schema('network.route-location@1').properties, 'the admin view names the node');

// The credential: 256 random bits, only with a location, and never with direct or wait.
const loc = { id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central' };
const sdkRouteBase = () => ({ name: 'relay.robotstreamer', title: 'RobotStreamer relay', project: null, allow: [{ host: 'robotstreamer.com', ports: [443] }],
    kind: 'tunnel', strategy: 'failover', when_none: 'direct', enabled: true, revision: 3, locations: [] });
const cred = 'A'.repeat(43);
const ses = 'ses_01JFZ8Q7S9W2XK3M4N5P6R7T8V';
const relay = 'wss://n-01.openvibe.link/__ov_egress';
ok('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: cred, relay_url: relay, expires_at: '2026-12-22T18:05:00Z' }, 'a location answer');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: 'short', relay_url: relay, expires_at: '2026-12-22T18:05:00Z' }, 'a short credential');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: cred, relay_url: relay }, 'a credential without an expiry');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: loc, session_id: ses, credential: cred, expires_at: '2026-12-22T18:05:00Z' }, 'a credential without the relay it is for');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: { ...loc, id: 'direct', kind: 'direct' }, session_id: ses, credential: cred, relay_url: relay, expires_at: '2026-12-22T18:05:00Z' }, 'direct never comes with a credential');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct', retry_after: 5 }, 'direct does not wait');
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

// direct is one location. openvibe-sdk/routes knows it by id (it dials from its own server, treats it as official and
// never asks for a credential), the open request refuses it by id, Network judges it by kind: so the id and the kind
// go together in every location shape, direct is official and no node carries it. Otherwise a credential could be
// handed out for the id direct, a direct answer could name a node, and a node or a community machine named direct
// would be taken by the SDK for its own server.
const asDirect = { id: 'direct', kind: 'direct', label: 'official', region: 'eu-central' };
const node1 = 'lnk_01JFZ8Q7S9W2XK3M4N5P6R7T8V';
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'location', location: { ...asDirect, kind: 'hosted' }, session_id: ses, credential: cred, relay_url: relay, expires_at: '2026-12-22T18:05:00Z' }, 'no credential for the id direct');
no('network.route-open-result@1', { route: 'chat.twitch', mode: 'direct', location: { ...community, kind: 'direct' } }, 'a direct answer names only direct');
ok('network.route-location@1', asDirect, 'the direct location');
no('network.route-location@1', { ...asDirect, kind: 'node', node_id: node1, label: 'community' }, 'a node is never named direct');
no('network.route-location@1', { ...asDirect, id: 'rs-1' }, 'direct has no other name');
no('network.route-location@1', { ...asDirect, label: 'community' }, 'direct is official');
no('network.route-location@1', { ...asDirect, node_id: node1 }, 'no node carries direct');
no('network.route@1', { ...sdkRouteBase(), locations: [{ ...asDirect, kind: 'node', label: 'community', state: 'ok' }] }, 'a route never lists a node as direct');
ok('network.route@1', { ...sdkRouteBase(), locations: [{ ...asDirect, state: 'ok' }] }, 'a route lists direct');

// The admin pauses in their own words, and a resume clears only the pause the admin looked at. Without a revision a
// resume sent from a page opened before a second refusal would clear that refusal unseen, and a whole-route or
// whole-location PUT from an older view would undo a pause, a drain or a switch made meanwhile.
const adminRoute = { title: 'RobotStreamer relay', allow: [{ host: 'robotstreamer.com', ports: [443] }], kind: 'tunnel', locations: [{ id: 'direct' }] };
ok('network.route-manage-request@1', { ...adminRoute, pause: 'RobotStreamer asked us to stop', expected_revision: 8 }, 'an admin pause with why');
no('network.route-manage-request@1', { ...adminRoute, pause: '' }, 'an admin pause says why');
ok('network.route-manage-request@1', { ...adminRoute, resume: true, expected_revision: 8 }, 'a resume names the revision it read');
no('network.route-manage-request@1', { ...adminRoute, resume: true }, 'a resume never clears a pause unseen');
no('network.route-manage-request@1', { ...adminRoute, resume: true, pause: 'stop', expected_revision: 8 }, 'pause and resume at once');
ok('network.route-manage-request@1', adminRoute, 'a new route needs no revision');
ok('network.route-location@1', { id: 'ov-node-01', kind: 'node', node_id: node1, label: 'official', region: 'eu-central', drain: true, revision: 4 }, 'a location PUT names its revision');
assert.match(c.schema('network.route-manage-request@1').description, /412 revision\.conflict/, 'a stale revision changes nothing');

// A refusal is an answer, and it says why: the health report names it, the route carries the pause, the event says it.
ok('network.route-health-request@1', { location: 'ov-node-01', state: 'refused', connect_ms: 90, detail: 'the other side answered 401', status: 401 }, 'a 401');
ok('network.route-health-request@1', { location: 'ov-node-01', state: 'refused', detail: 'stop', code: 'stopped' }, 'a stop');
no('network.route-health-request@1', { location: 'ov-node-01', state: 'refused', status: 401 }, 'a refusal without why');
no('network.route-health-request@1', { location: 'ov-node-01', state: 'refused', detail: '' }, 'an empty why');
no('network.route-health-request@1', { location: 'ov-node-01', state: 'slow', code: 'banned' }, 'a ban is only a refusal');
// 401, 403 and 429 are refusals, never a broken location: reported as down or slow they would count toward the breaker
// and send the caller to another location around the refusal. An ordinary failure (503, a timeout) stays down.
for (const status of [401, 403, 429]) {
    for (const state of ['ok', 'slow', 'down']) {
        no('network.route-health-request@1', { location: 'ov-node-01', state, connect_ms: 84, detail: `the other side answered ${status}`, status }, `a ${status} is never ${state}`);
    }
    ok('network.route-health-request@1', { location: 'ov-node-01', state: 'refused', connect_ms: 84, detail: `the other side answered ${status}`, status }, `a ${status} is refused`);
}
ok('network.route-health-request@1', { location: 'ov-node-01', state: 'down', connect_ms: null, detail: 'service unavailable', status: 503 }, 'a 503 is down');
// The answer: a refused location means the route is paused, so a consumer never takes it for a failed location.
const healthResult = { route: 'relay.robotstreamer', location: 'ov-node-01', breaker_until: null };
ok('network.route-health-result@1', { ...healthResult, state: 'refused', paused: true }, 'a refusal pauses the route');
no('network.route-health-result@1', { ...healthResult, state: 'refused', paused: false }, 'a refusal is never an unpaused route');
ok('network.route-health-result@1', { ...healthResult, state: 'down', paused: false }, 'a down location leaves the route running');
assert.deepEqual(route.properties.paused.properties.code.enum, ['refused', 'banned', 'stopped', 'admin']);
assert.deepEqual(route.properties.paused.required, ['code', 'reason', 'at'], 'a pause says why');
assert.ok(c.schema('network.route.refused@1').required.includes('reason'), 'the refused event says why');
assert.deepEqual(c.schema('network.route-health-request@1').properties.state.enum, ['ok', 'slow', 'down', 'refused']);
assert.deepEqual(route.properties.locations.items.properties.state.enum, ['ok', 'slow', 'down', 'refused'], 'a report and the state it sets use the same words');

// What openvibe-sdk/routes (SDK #426, src/routes.js) sends and reads, object for object.
// It reads GET /api/v1/routes/:name as { route } and uses route.enabled, paused, allow, strategy, roll_minutes,
// when_none and locations[] { id, label, region, drain, weight }.
assert.equal(cap('network.routes.read').routeSchemas['GET /api/v1/routes/:name'].outputSchema, 'network.route-result@1', 'one route answers { route }');
const sdkRoute = { name: 'relay.robotstreamer', title: 'RobotStreamer relay', project: null, allow: [{ host: '*.robotstreamer.com', ports: [443] }],
    kind: 'tunnel', strategy: 'rolling', roll_minutes: 30, when_none: 'direct', official_only: false, enabled: true, paused: null, revision: 7,
    locations: [{ id: 'direct', kind: 'direct', label: 'official', region: 'eu-central', state: 'ok' },
        { id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central', weight: 2, drain: true, state: 'down', breaker_until: '2026-12-22T18:02:00Z', connect_ms: null }] };
ok('network.route-result@1', { route: sdkRoute }, 'the route the SDK reads');
for (const k of ['id', 'label', 'region', 'drain', 'weight']) assert.ok(k in route.properties.locations.items.properties, `a location carries ${k}, which the SDK reads`);
no('network.route@1', { ...sdkRoute, strategy: 'failover' }, 'roll_minutes only with rolling');
no('network.route@1', (({ revision, ...x }) => x)(sdkRoute), 'every route has its revision');
// POST /open: { location, host, port } for a location the SDK chose (never direct, which needs no credential).
ok('network.route-open-request@1', { location: 'ov-node-01', host: 'chat.robotstreamer.com', port: 443 }, 'the SDK\'s open');
no('network.route-open-request@1', { location: 'direct', host: 'chat.robotstreamer.com', port: 443 }, 'no credential for direct');
// POST /health: { location, state, connect_ms, detail } as report() builds it.
for (const [state, connect_ms, detail] of [['ok', 84, null], ['slow', 2500, null], ['down', null, 'connect ETIMEDOUT'], ['refused', 84, 'the other side answered 429']]) {
    ok('network.route-health-request@1', { location: 'ov-node-01', state, connect_ms, detail }, `the SDK's ${state} report`);
}
// The events it handles: route.changed by name (with the revision), route.refused by name with a reason.
ok('network.route.changed@1', { name: 'relay.robotstreamer', change: 'paused', revision: 8, at: '2026-12-22T18:00:00Z' }, 'changed');
ok('network.route.refused@1', { name: 'relay.robotstreamer', location: 'ov-node-01', code: 'banned', reason: 'banned from chat', at: '2026-12-22T18:00:00Z' }, 'refused');

// Only hosts, never addresses; ports 1 to 65535; a new route starts off.
no('network.route-open-request@1', { host: '192.168.1.1', port: 443 }, 'an address is not a host');
no('network.route-open-request@1', { host: 'localhost', port: 443 }, 'localhost is not a public host');
no('network.route-open-request@1', { host: 'twitch.tv', port: 70000 }, 'a port past 65535');
assert.equal(c.schema('network.route-manage-request@1').properties.enabled.default, false, 'a new route starts off');
assert.equal(c.schema('network.route-manage-request@1').properties.official_only.default, false, 'official_only is a switch that starts off');
assert.equal(c.schema('network.route-location@1').properties.enabled.default, false, 'a new location starts off');
assert.equal(c.schema('network.route-location@1').properties.drain.default, false, 'drain starts off');
for (const s of ['failover', 'rolling', 'nearest', 'sticky', 'spread']) {
    assert.ok(route.properties.strategy.enum.includes(s), `the ${s} strategy`);
}

// The published TypeScript says what validate() says. A location record always carries its revision (a typed handler
// cannot return one an admin could not drain or switch with), and the health report and the open answer are closed
// (a mistyped status, stats, does not compile into a report validation refuses).
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const declaration = (id) => {
    const start = dts.indexOf(`\n/** ${id}@1.0.0 (owner: network) */\n`);
    assert.ok(start >= 0, `the package declares ${id}`);
    const end = dts.indexOf('\n/** ', dts.indexOf('\n */\n', start));
    return dts.slice(start, end < 0 ? undefined : end);
};
const published = Object.fromEntries(['network.route-caps', 'network.route-location', 'network.route-location-record',
    'network.route-location-list-result', 'network.route-open-result', 'network.route-health-request'].map((id) => [id, declaration(id)]));
assert.match(published['network.route-location-record'], /export type NetworkRouteLocationRecord = NetworkRouteLocation & \{\s*"?revision"?: number;?\s*\};/,
    'the published location record requires its revision');
for (const id of ['network.route-health-request', 'network.route-open-result']) {
    assert.ok(!published[id].includes('[k: string]'), `the published ${id} carries no arbitrary key`);
}
let ts = null;
try { ts = require('typescript'); } catch { ts = null; }
if (!ts) console.log('routes types: skipped (no typescript compiler here; the declarations were checked as text)');
else {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'ov-routes-types-'));
    try {
        fs.writeFileSync(path.join(dir, 'routes.d.ts'), Object.values(published).join('\n'));
        const file = path.join(dir, 'use.ts');
        fs.writeFileSync(file, [
            "import type { NetworkRouteLocationRecord, NetworkRouteLocationListResult, NetworkRouteHealthRequest, NetworkRouteOpenResult } from './routes';",
            "const rec: NetworkRouteLocationRecord = { id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central', revision: 4 };",
            'const next: number = rec.revision + 1;',
            '// @ts-expect-error an answered location names its revision',
            "const unrevised: NetworkRouteLocationRecord = { id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central' };",
            '// @ts-expect-error a listed location names its revision',
            "const list: NetworkRouteLocationListResult = { locations: [{ id: 'ov-node-01', kind: 'node', label: 'official', region: 'eu-central' }] };",
            "const report: NetworkRouteHealthRequest = { location: 'ov-node-01', state: 'down', connect_ms: null, detail: 'service unavailable', status: 503 };",
            '// @ts-expect-error status is not stats',
            "const typo: NetworkRouteHealthRequest = { location: 'ov-node-01', state: 'down', detail: 'service unavailable', stats: 503 };",
            "const opened: NetworkRouteOpenResult = { route: 'chat.twitch', mode: 'wait', retry_after: 5 };",
            '// @ts-expect-error an open answer has no other field',
            "const extra: NetworkRouteOpenResult = { route: 'chat.twitch', mode: 'wait', retry_after: 5, retry: 5 };",
            'void [rec, next, unrevised, list, report, typo, opened, extra];',
        ].join('\n'));
        const program = ts.createProgram([file], {
            strict: true, noEmit: true, skipLibCheck: true, types: [],
            module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, moduleResolution: ts.ModuleResolutionKind.NodeJs,
        });
        const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
        assert.deepEqual(diags, [], 'the published route types refuse what the schemas refuse');
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

console.log('routes: ok');
