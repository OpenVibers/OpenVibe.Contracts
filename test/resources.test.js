'use strict';
// ADR-048 (plan T13): resource names and the control-operation contract every console action uses.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const c = require('../index.js');
const resources = require('../lib/resources');
const fx = (id, kind, f) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', id, kind, f), 'utf8'));

const name = fx('common.resource-name', 'valid', 'media-object.json');
assert.strictEqual(c.resources, resources, 'index.js exports lib/resources.js');
const parts = c.resources.parse(name);
assert.deepStrictEqual(Object.keys(parts), ['service', 'project_id', 'type', 'id'], 'a name parses into its four segments');
assert.strictEqual(parts.service, 'media');
assert.strictEqual(c.resources.format(parts), name, 'format is the inverse of parse');
assert.strictEqual(c.resources.parse(fx('common.resource-name', 'invalid', 'not-an-ovrn.json')), null, 'a non-name parses to null');
assert.strictEqual(c.resources.parse(42), null);
assert.strictEqual(c.resources.parse(fx('common.resource-name', 'invalid', 'user-id.json')), null, 'a name whose id is a person parses to null');
assert.throws(() => c.resources.format({ ...parts, project_id: 'usr_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4' }), TypeError, 'format refuses segments that make no name');
for (const f of ['media-object.json', 'zone-object-zone.json', 'run-sandbox.json']) {
    const n = fx('common.resource-name', 'valid', f);
    assert.ok(c.resources.checkName(n).valid && c.resources.parse(n), `${f}: the schema and parse agree`);
}

// A resource summary composes its own name.
const summary = { id: 'wch_01K6R3A1B2C3D4E5F6G7H8J9KA', kind: 'watch.watch', service: 'watch', project_id: 'prj_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4', state: 'active', created_at: '2026-10-04T12:00:00Z' };
assert.strictEqual(c.resources.nameOf(summary), 'ovrn:watch:prj_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4:watch/wch_01K6R3A1B2C3D4E5F6G7H8J9KA');
assert.strictEqual(c.resources.nameOf({ ...summary, service: 'media' }), null, 'a kind of another service names nothing');
assert.strictEqual(c.resources.nameOf({ ...summary, project_id: undefined }), null, 'a summary without a project names nothing');

// Host renamed its site id prefix from site_ (four letters) to sit_ (three), so host.site now composes an OVRN.
const site = { ...summary, id: 'sit_01K6R3A1B2C3D4E5F6G7H8J9KA', kind: 'host.site', service: 'host' };
assert.strictEqual(c.resources.nameOf(site), 'ovrn:host:prj_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4:site/sit_01K6R3A1B2C3D4E5F6G7H8J9KA');

// A person-owned robot (Bot holds no projects): listed with its rob_ id, never named.
assert.match(c.ids.newId('robot'), /^rob_[0-9A-HJKMNP-TV-Z]{26}$/);
const robot = { id: c.ids.newId('robot'), kind: 'bot.robot', service: 'bot', owner: { type: 'user', id: 'usr_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4' }, state: 'idle', created_at: '2026-10-10T12:00:00Z' };
assert.ok(c.validate('common.resource-summary@1', robot).valid, 'a robot summary without a project is valid');
assert.strictEqual(c.resources.nameOf(robot), null, 'and has no OVRN');
// OpenRestream's stream definitions: std_ ids, person-owned, so listed and never named either.
const stream = { ...robot, id: c.ids.newId('stream'), kind: 'openre.stream', service: 'openre', state: 'active' };
assert.match(stream.id, /^std_[0-9A-HJKMNP-TV-Z]{26}$/);
assert.ok(c.validate('common.resource-summary@1', stream).valid);
assert.strictEqual(c.resources.nameOf(stream), null);

// AI's batches (plan item 212): ai.resource.read is active and first-party, owned by AI and listed in its manifest. AI
// serves the index (OpenVibe.AI #1036), so Services' registry (listed AND active AND an internalOrigin) now takes AI in.
const aiRead = c.capabilities.get('ai.resource.read');
assert.ok(aiRead && aiRead.owner === 'ai' && aiRead.status === 'active' && aiRead.visibility === 'first-party', 'ai.resource.read is an active first-party capability of AI');
// The authorities OpenVibe.Services reads: its server/authorities/index.js keeps a service that is not retired or a
// placeholder, lists <id>.resource.read, has that capability active, and names an internalOrigin.
const authorities = c.services.manifests.filter((m) => m.id !== 'services' && !['retired', 'placeholder'].includes(m.status)
    && (m.capabilities || []).includes(`${m.id}.resource.read`)
    && (c.capabilities.get(`${m.id}.resource.read`) || {}).status === 'active' && m.internalOrigin).map((m) => m.id);
assert.ok(authorities.includes('ai'), 'Services takes AI in as an authority of its resource index');
assert.ok(!c.services.manifests.find((m) => m.id === 'ai').capabilities.includes('ai.resource.control'), 'Services can find AI\'s batches but sends AI no control request');
assert.deepStrictEqual([aiRead.inputSchema, aiRead.outputSchema], ['common.no-body@1', 'common.resource-list-result@1']);
assert.deepStrictEqual(aiRead.implementedBy, ['GET /api/v1/resources', 'GET /api/v1/resources/:ovrn']);
assert.ok(c.services.manifests.find((m) => m.id === 'ai').capabilities.includes('ai.resource.read'), 'the AI manifest lists it');
// An app's batch carries its project but a bat_<hex> id, so it is listed and never named; a person's own has no project.
const batch = { id: 'bat_0123456789abcdef01234567', kind: 'ai.batch', service: 'ai', project_id: 'prj_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4', owner: { type: 'app', id: 'app_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4' }, name: '12 prompts', state: 'running', created_at: '2026-12-22T12:00:00Z' };
assert.ok(c.validate('common.resource-summary@1', batch).valid, 'an app batch summary is valid');
assert.strictEqual(c.resources.nameOf(batch), null, 'and has no OVRN');
const { project_id: _project, ...appless } = batch;
const ownBatch = { ...appless, owner: { type: 'user', id: 'usr_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4' }, state: 'cancelled' };
assert.ok(c.validate('common.resource-summary@1', ownBatch).valid, 'a person\'s own batch summary is valid');

// Support's tickets (plan item 212): they live in OpenVibe.Help (help_tickets), not Chat, so help.resource.read is
// planned and first-party, owned by Help and listed in its manifest; Services leaves Help out until it is active.
const helpRead = c.capabilities.get('help.resource.read');
assert.ok(helpRead && helpRead.owner === 'help' && helpRead.status === 'planned' && helpRead.visibility === 'first-party', 'help.resource.read is a planned first-party capability of Help');
assert.deepStrictEqual([helpRead.inputSchema, helpRead.outputSchema], ['common.no-body@1', 'common.resource-list-result@1']);
assert.deepStrictEqual(helpRead.implementedBy, ['GET /api/v1/resources', 'GET /api/v1/resources/:ovrn']);
assert.ok(c.services.manifests.find((m) => m.id === 'help').capabilities.includes('help.resource.read'), 'the Help manifest lists it');
assert.match(helpRead.description, /never the subject, a message, the page address/, 'the summary promises metadata only');
// A ticket is a person's: no project, so listed and never named; one not about a site has no name.
const ticket = { id: 'tkt_01K6R3A1B2C3D4E5F6G7H8J9KA', kind: 'help.ticket', service: 'help', owner: { type: 'user', id: 'usr_01K6R2Z8C4V7M9Q3T5W1X2Y3Z4' }, name: 'openvibe.live', state: 'waiting', created_at: '2026-12-22T12:00:00Z', updated_at: '2026-12-22T13:00:00Z' };
assert.ok(c.validate('common.resource-summary@1', ticket).valid, 'a ticket summary is valid');
assert.strictEqual(c.resources.nameOf(ticket), null, 'and has no OVRN');
const { name: _site, ...general } = ticket;
assert.ok(c.validate('common.resource-summary@1', { ...general, state: 'solved' }).valid, 'a ticket about no one site is valid without a name');

// Control requests: the schema passes these, the cross-field rules refuse them.
for (const f of ['other-project.json', 'create-with-resource.json']) {
    const q = fx('common.resource-control-request', 'invalid', f);
    assert.ok(c.validate('common.resource-control-request@1', q).valid, `${f} is schema-valid`);
    assert.ok(!c.resources.checkControlRequest(q).valid, `${f} is refused by the cross-field check`);
}
const other = c.resources.checkControlRequest(fx('common.resource-control-request', 'invalid', 'other-project.json'));
assert.ok(other.errors.some((e) => e.path === '/resource' && /must name a resource of project/.test(e.message)), 'a resource of another project is refused');
const del = c.resources.checkControlRequest(fx('common.resource-control-request', 'invalid', 'delete-without-resource.json'));
assert.ok(del.errors.some((e) => e.path === '/resource' && /required for delete/.test(e.message)), 'delete names its resource');
assert.ok(!c.resources.checkControlRequest(fx('common.resource-control-request', 'invalid', 'both-names.json')).valid, 'resource and resource_kind together are refused');

// Control results: problem and confirmation_required fit the state.
for (const f of ['failed-without-problem.json', 'done-with-confirmation.json', 'refused-bare.json']) {
    const r = fx('common.resource-control-result', 'invalid', f);
    assert.ok(c.validate('common.resource-control-result@1', r).valid && !c.resources.checkControlResult(r).valid, `${f}: schema-valid, refused by the state rules`);
}
const pending = fx('common.resource-control-result', 'valid', 'pending.json');
assert.ok(!c.resources.checkControlResult({ ...pending, problem: fx('common.resource-control-result', 'valid', 'failed-problem.json').problem }).valid, 'pending carries no problem');
