'use strict';
// run.workspace-binding@1 (plan 283, design only): an Actor task's durable workspace tied to each worker
// attempt's allocation generation, lease, harness and checkpoint/artifact/conversation references, each
// with an owner and a finite expiry, plus the idempotency key services reconcile on without a shared
// database. The reconcile function below is a deterministic reference model of the rule the schema's
// description states, not an implementation.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const ID = 'run.workspace-binding';
const REF = `${ID}@1`;
const DIR = path.join(ROOT, 'fixtures', ID);
const read = (rel) => JSON.parse(fs.readFileSync(path.join(DIR, rel), 'utf8'));
const valid = (v) => contracts.validate(REF, v).valid;
const copy = (v) => JSON.parse(JSON.stringify(v));

// Design only: catalogued as planned and internal, and nothing grants, routes or runs it yet.
const entry = contracts.catalog.find((c) => c.id === ID);
assert.ok(entry, `${ID} is in the catalog`);
assert.strictEqual(entry.status, 'planned', 'the binding is design only');
assert.strictEqual(entry.visibility, 'internal', 'the binding is not public');
assert.strictEqual(entry.owner, 'run');
const manifests = path.join(ROOT, 'manifests');
const named = [];
(function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.json') && fs.readFileSync(p, 'utf8').includes(REF)) named.push(path.relative(ROOT, p));
    }
})(manifests);
assert.deepStrictEqual(named, [], 'no capability or service manifest uses the binding yet');

// Fixtures.
const example = read('valid/example.json');
assert.ok(valid(example), 'the example validates');
for (const f of fs.readdirSync(path.join(DIR, 'invalid'))) {
    assert.ok(!valid(read(`invalid/${f}`)), `invalid/${f} is refused`);
}

// Every link has an owner and a finite expiry.
for (const part of ['allocation', 'lease', 'harness']) {
    for (const field of ['owner', 'expires_at']) {
        const x = copy(example);
        delete x.attempts[1][part][field];
        assert.ok(!valid(x), `${part} without ${field} is refused`);
        const y = copy(example);
        y.attempts[1][part][field] = null;
        assert.ok(!valid(y), `${part} with a null ${field} is refused`);
    }
}
const withRef = (ref) => { const x = copy(example); x.attempts[1].refs = [ref]; return x; };
const ref = { kind: 'artifact', id: 'art-1', owner: 'service:run', expires_at: '2027-01-01T00:00:00Z' };
assert.ok(valid(withRef(ref)), 'an owned, expiring artifact reference validates');
assert.ok(!valid(withRef({ ...ref, expires_at: null })), 'a reference that never expires is refused');
assert.ok(!valid(withRef({ ...ref, owner: 'user:usr_01JAB2C3D4E5F6G7H8J9K0MNPQ' })), 'a reference is owned by a service');
assert.ok(!valid(withRef({ ...ref, kind: 'transcript' })), 'only checkpoint, artifact and conversation');
assert.ok(!valid(withRef({ ...ref, id: 'https://x.example/a?sig=abc' })), 'a signed URL is not a reference');

// The allocation carries its generation and the capability's name; attempt states and timestamps agree.
const alloc = (patch) => { const x = copy(example); Object.assign(x.attempts[1].allocation, patch); return x; };
assert.ok(!valid(alloc({ generation: 0 })), 'generations start at 1');
assert.ok(!valid(alloc({ capability: 'Bearer abc' })), 'the capability is an id, never a grant');
const ended = copy(example);
ended.attempts[1].state = 'ended';
assert.ok(!valid(ended), 'an ended attempt has ended_at');
ended.attempts[1].ended_at = '2026-12-22T11:00:00Z';
assert.ok(valid(ended), 'a binding with no current attempt is between tries or done');
const running = copy(example);
running.attempts[1].ended_at = '2026-12-22T11:00:00Z';
assert.ok(!valid(running), 'a current attempt has not ended');
assert.ok(!valid({ ...example, idempotency_key: '' }), 'the idempotency key is required and not blank');
assert.ok(!valid({ ...example, workspace_id: 'tsk_01JFZ0A1B2C3D4E5F6G7H8J9KN' }), 'the workspace id is a wsp_ id');

// Reference model: each service keeps its own copy and applies a binding by (workspace, key).
function reconcile(held, incoming) {
    if (!valid(incoming)) return { held, applied: false, why: 'invalid' };
    if (!held) return { held: { binding: incoming, keys: [incoming.idempotency_key] }, applied: true };
    if (held.binding.workspace_id !== incoming.workspace_id) return { held, applied: false, why: 'other workspace' };
    if (held.keys.includes(incoming.idempotency_key)) return { held, applied: false, why: 'repeat' };
    if (incoming.revision <= held.binding.revision) return { held, applied: false, why: 'old revision' };
    const gens = new Map();
    for (const a of held.binding.attempts) gens.set(a.allocation.id, Math.max(gens.get(a.allocation.id) || 0, a.allocation.generation));
    for (const a of incoming.attempts) {
        if (a.state === 'current' && a.allocation.generation < (gens.get(a.allocation.id) || 0)) return { held, applied: false, why: 'stale generation' };
    }
    return { held: { binding: incoming, keys: [...held.keys, incoming.idempotency_key] }, applied: true };
}
let r = reconcile(null, example);
assert.ok(r.applied);
assert.strictEqual(reconcile(r.held, example).why, 'repeat', 'the same key again changes nothing');
assert.strictEqual(reconcile(r.held, { ...example, idempotency_key: 'late', revision: 3 }).why, 'old revision');
const zombie = copy(example);
zombie.revision = 5;
zombie.idempotency_key = 'worker-1:late-write';
zombie.attempts = [{ ...zombie.attempts[0], state: 'current', ended_at: null }];
assert.ok(valid(zombie), 'the late write is well formed');
assert.strictEqual(reconcile(r.held, zombie).why, 'stale generation', 'a worker that lost its allocation cannot write');
const next = copy(ended);
next.revision = 5;
next.idempotency_key = 'actor:attempt-2:end';
r = reconcile(r.held, next);
assert.ok(r.applied, 'a newer revision under a new key applies');
assert.strictEqual(r.held.binding.attempts.filter((a) => a.state === 'current').length, 0);

// Published in the generated bundle and types.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
assert.ok(bundle.contracts[ID], 'the generated JSON Schema bundle carries the binding');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(dts.includes('RunWorkspaceBinding'), 'the generated types carry the binding');

console.log('run workspace binding: design-only binding, owned expiring references, idempotent reconcile passed');
