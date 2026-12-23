'use strict';
// Routes R1 (plan-routes-1222): the contracts Network (R2) and openvibe-sdk/routes (R3) build against.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const fixture = (id, kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', id, kind, `${name}.json`), 'utf8'));
const valid = (id, v) => c.validate(`${id}@1`, v).valid;

const ids = ['network.route', 'network.route-location', 'network.route-open-request', 'network.route-open-result',
    'network.route-health-report', 'network.route-list-result', 'network.route.changed', 'network.route.refused'];
for (const id of ids) {
    const entry = c.resolve(`${id}@1`);
    assert.ok(entry && entry.owner === 'network' && entry.status === 'planned', `${id} is a planned Network contract`);
    for (const kind of ['valid', 'invalid']) {
        for (const f of fs.readdirSync(path.join(ROOT, 'fixtures', id, kind))) {
            assert.equal(valid(id, fixture(id, kind, f.replace(/\.json$/, ''))), kind === 'valid', `${id} ${kind}/${f}`);
        }
    }
}

// A route only names hosts, never an address, and starts switched off.
const route = fixture('network.route', 'valid', 'failover');
for (const host of ['10.0.0.5', '127.0.0.1', '[::1]', 'localhost', 'Robotstreamer.com']) {
    assert.ok(!valid('network.route', { ...route, allow: [{ host, ports: [443] }] }), `${host} is not a route host`);
}
assert.equal(c.schema('network.route').properties.enabled.default, false, 'a new route is off');
assert.ok(!valid('network.route', { ...route, strategy: 'random' }), 'only the five strategies');
assert.ok(!valid('network.route', { ...route, when_none: 'next' }), 'when_none is direct or wait');

// A location never shows its address or the person behind it.
const loc = fixture('network.route-location', 'valid', 'community');
for (const k of ['address', 'ip', 'host', 'owner', 'user', 'email']) assert.ok(!valid('network.route-location', { ...loc, [k]: 'x' }), `a location has no ${k}`);
assert.equal(c.schema('network.route-location').properties.drain.default, false);

// The open answer: a node needs url and credential, direct has neither.
const open = fixture('network.route-open-result', 'valid', 'node');
assert.ok(!valid('network.route-open-result', { ...open, url: 'http://connect.openvibe.network/x' }), 'the url is wss or https');
assert.ok(!valid('network.route-open-result', { ...open, location: { ...open.location, owner: 'usr_x' } }), 'the answer names no person');
// The region is the one thing the caller learns about where the location is: never an address.
for (const region of ['203.0.113.5', '2001:db8::1', 'node.example.com', 'Home of Alex']) {
    assert.ok(!valid('network.route-open-result', { ...open, location: { ...open.location, region } }), `${region} is not a region in the open answer`);
    assert.ok(!valid('network.route-location', { ...loc, region }), `${region} is not a location region`);
}

// A refusal says why; a failure never carries a refusal.
for (const reason of ['unauthorized', 'forbidden', 'rate_limited', 'banned', 'stop']) {
    assert.ok(valid('network.route-health-report', { location: 'direct', outcome: 'refused', refusal: { reason }, at: '2026-12-22T18:00:00Z' }), reason);
}

// Capabilities: read and use are public and project-scoped, manage is internal and sensitive; all planned.
const caps = Object.fromEntries(['read', 'use', 'manage'].map((v) => [v, c.capabilities.get(`network.routes.${v}`)]));
for (const [v, cap] of Object.entries(caps)) {
    assert.ok(cap && cap.owner === 'network' && cap.status === 'planned' && cap.description.startsWith('PLANNED'), `network.routes.${v} is planned`);
    assert.deepEqual(cap.permissions, [`routes:${v}`]);
    assert.ok(c.validate('capabilities.capability@1', cap).valid);
}
assert.ok(caps.read.visibility === 'public' && caps.read.resourceConstraints.includes('project') && caps.read.outputSchema === 'network.route-list-result@1');
assert.ok(caps.use.visibility === 'public' && caps.use.resourceConstraints.includes('project') && caps.use.events.includes('network.route.refused'));
assert.equal(caps.use.routeSchemas['POST /api/v1/routes/:name/open'].outputSchema, 'network.route-open-result@1');
assert.equal(caps.use.routeSchemas['POST /api/v1/routes/:name/health'].inputSchema, 'network.route-health-report@1');
assert.ok(caps.manage.visibility === 'internal' && caps.manage.sensitive === true && caps.manage.events.includes('network.route.changed'));
// A refusal report pauses the route, a change sites follow through network.route.changed.
assert.ok(caps.use.events.includes('network.route.changed'), 'a refusal that pauses the route announces the change');
// Delete and resume name the route in the path only: no route body, and DELETE takes no query of route fields.
const manageShape = (route) => ({ ...caps.manage, ...(caps.manage.routeSchemas || {})[route] });
assert.equal(manageShape('DELETE /api/v1/routes/:name').inputSchema, 'common.no-body@1', 'DELETE carries no route');
assert.equal(manageShape('DELETE /api/v1/routes/:name').outputSchema, 'common.no-body@1');
assert.equal(manageShape('POST /api/v1/routes/:name/resume').inputSchema, 'common.no-body@1', 'resume carries no route');
assert.equal(manageShape('POST /api/v1/routes/:name/resume').outputSchema, 'network.route@1', 'resume answers the route');
assert.equal(manageShape('PUT /api/v1/routes/:name').inputSchema, 'network.route@1');
assert.equal(manageShape('PUT /api/v1/routes/:name').requestBodyRequired, true, 'a PUT without a route is refused');
{
    // Once R2 makes them active, the generated Network API has the same shapes.
    const { buildOpenApi } = require('../lib/openapi.js');
    const rd = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
    const dir = (d) => fs.readdirSync(path.join(ROOT, d)).filter((f) => f.endsWith('.json')).map((f) => rd(`${d}/${f}`));
    const capabilities = dir('manifests/capabilities').map((m) => (m.id.startsWith('network.routes.') ? { ...m, status: 'active' } : m));
    const services = Object.fromEntries(dir('manifests/services').map((m) => [m.id, m]));
    const doc = buildOpenApi({ catalog: rd('contracts/catalog.json').contracts, capabilities, services, version: '0' }).docs.network;
    const del = doc.paths['/api/v1/routes/{name}'].delete;
    assert.deepEqual((del.parameters || []).map((p) => p.name), ['name'], 'DELETE asks only for the name');
    assert.ok(!doc.paths['/api/v1/routes/{name}/resume'].post.requestBody, 'resume has no body');
    assert.equal(doc.paths['/api/v1/routes/{name}'].put.requestBody.required, true);
}
assert.ok(c.capabilities.check({ cap: ['network.routes.use'] }, 'network.routes.use').allowed, 'a grant of use is honoured');
assert.ok(!c.capabilities.check({ cap: ['network.routes.read', 'network.routes.use'] }, 'network.routes.manage').allowed, 'read and use never manage');

// Events: Network produces both; neither carries a credential.
const network = c.services.get('network');
for (const ev of ['network.route.changed', 'network.route.refused']) {
    assert.ok(network.eventsProduced.includes(ev), `network produces ${ev}`);
    assert.ok(!('credential' in c.schema(ev).properties), `${ev} carries no credential`);
}
// Not served yet: no Network route is generated for them, and the service does not claim them.
for (const v of ['read', 'use', 'manage']) assert.ok(!network.capabilities.includes(`network.routes.${v}`));

// The words a person reads say route and location.
for (const id of ids) assert.doesNotMatch(JSON.stringify(c.schema(id)), /prox(y|ies)/i, `${id} never says proxy`);
for (const v of ['read', 'use', 'manage']) assert.doesNotMatch(caps[v].description, /prox(y|ies)/i);
console.log('network routes: 8 contracts, 3 capabilities, 2 events');
