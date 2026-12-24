'use strict';
// The agent sheet's Access contract (plan 57): Actor's three sheet routes are named under
// actor.agent.manage, and actor.agent-sheet@1 types the display-only access list (id, plain
// label and since) while refusing the exact target a standing permission matches on.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'actor.agent-sheet@1';
const sheet = (agent) => ({
    agent: { id: 'agt_00000000000000000000000009', name: 'Helper', face: null, state: 'idle', instructions: 'Help', voice: null, ...agent },
    now: null, work: [], asks: [], asks_empty: null, computer: null, schedules: [], memory: [], activity: [],
});

const cap = contracts.capabilities.get('actor.agent.manage');
assert.ok(cap, 'actor.agent.manage exists');
for (const route of [
    'PATCH /api/v1/me/agents/:id/memory/:mem',
    'DELETE /api/v1/me/agents/:id/memory/:mem',
    'DELETE /api/v1/me/agents/:id/access/:allowId',
]) assert.ok(cap.implementedBy.includes(route), `actor.agent.manage names ${route}`);

const entry = contracts.catalog.find((c) => c.id === 'actor.agent-sheet');
assert.strictEqual(entry.version, '1.1.0', 'actor.agent-sheet@1 carries the additive access version');
const accessSchema = contracts.schema(ref).properties.agent.properties.access;
assert.ok(accessSchema && accessSchema.type === 'array', 'actor.agent-sheet@1 types agent.access');
assert.deepStrictEqual(accessSchema.items.required, ['id', 'what', 'since']);
assert.strictEqual(accessSchema.items.additionalProperties, false, 'no matching target can leak into Access');

const valid = read('fixtures/actor.agent-sheet/valid/access.json');
assert.strictEqual(contracts.validate(ref, valid).valid, true, 'a sheet with display-only Access validates');
assert.strictEqual(contracts.validate(ref, read('fixtures/actor.agent-sheet/valid/idle.json')).valid, true, 'a sheet from before Access stays valid');
for (const f of ['access-target-leak.json', 'access-bad-id.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/actor.agent-sheet/invalid/${f}`)).valid, false, `${f} is refused`);
}
assert.strictEqual(contracts.validate(ref, sheet({ access: [{ id: 'alw_00000000000000000000000001', what: 'Always allow: Computer use', since: '2026-12-22T15:00:00Z' }] })).valid, true);
assert.strictEqual(contracts.validate(ref, sheet({ access: [{ id: 'alw_00000000000000000000000001', what: '', since: '2026-12-22T15:00:00Z' }] })).valid, false, 'a blank label is refused');
assert.strictEqual(contracts.validate(ref, sheet({ access: [{ id: 'alw_00000000000000000000000001', what: 'Always allow: Computer use', since: 'not-a-time' }] })).valid, false, 'since must be a date-time');

const bundle = read('generated/json-schema/bundle.json');
const published = bundle.contracts['actor.agent-sheet'].schema.properties.agent.properties.access;
assert.ok(published && published.items.required.includes('what'), 'generated JSON Schema carries access');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(/access\?: \{\s+id\?: string;/.test(dts) || /access\?: Acto.*Access/.test(dts) || dts.includes('what?: string'), 'generated types carry access');
const openapi = read('generated/openapi/actor.json');
assert.ok(openapi.paths['/api/v1/me/agents/{id}/access/{allowId}'], 'generated Actor OpenAPI lists the take-back route');

console.log('actor agent-sheet access: all checks passed');
