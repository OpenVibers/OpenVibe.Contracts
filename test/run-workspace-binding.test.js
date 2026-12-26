'use strict';
// run.workspace-binding@1 (plan 283, design only): an Actor task's durable workspace tied to each worker
// attempt's allocation generation, lease, harness and checkpoint/artifact/conversation references, each
// with an owner and a finite expiry, plus the one writer (service:run) and the idempotency key services
// reconcile on without a shared database. The reconcile function below is a deterministic reference model of the rule the schema's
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

// Every link is an id, never a token or a URL: a JWT (the platform's own grant) or a URL with a secret in its path
// would otherwise pass the id pattern.
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ sub: 'service:run', cap: 'run.session.create' })}.c2lnbmVk`;
assert.ok(!valid(withRef({ ...ref, id: jwt })), 'a JWT is not a reference');
assert.ok(!valid(withRef({ ...ref, id: `grant/${jwt}` })), 'a JWT inside an id is not a reference');
assert.ok(!valid(alloc({ id: jwt })), 'an allocation id is never the grant token');
for (const part of ['lease', 'harness']) {
    const x = copy(example);
    x.attempts[1][part].id = jwt;
    assert.ok(!valid(x), `a ${part} id is never a token`);
}
assert.ok(!valid(withRef({ ...ref, id: 'https://hooks.example.com/services/T000/B000/not-a-real-secret' })), 'a URL is not a reference, even without a query');
assert.ok(valid(withRef({ ...ref, id: 'ovrn:media:prj_01J0000000000000000000000A:object/med_01K0000000000000000000000B' })), 'an ovrn id is a reference');
// A URL parser reads each of these as https://hooks.example.com/…, so each is a URL with the secret in its path.
for (const url of ['https:/hooks.example.com/services/T000/B000/x', 'https:hooks.example.com/services/T000/B000/x',
    'HTTPS:/hooks.example.com/services/T000/B000/x', '//hooks.example.com/services/T000/B000/x', 'wss:/relay.example.com/k',
    'file:/etc/secret', 'grant/https:/hooks.example.com/x']) {
    assert.ok(/^https?:|^wss:|^file:/.test(new URL(url, 'https://base.example/').href), `${url} is a URL`);
    assert.ok(!valid(withRef({ ...ref, id: url })), `${url} is not a reference`);
    assert.ok(!valid(alloc({ id: url })), `${url} is not an allocation id`);
}
for (const id of ['codex:thread-7f3a', 'dev_01J8Z4M2Q0R7T9YV3K6N8P1W2X/desk-s0mnpqr', 'ses_01JFZ0B1B2C3D4E5F6G7H8J9KM', 'run:https-proxy/a']) {
    assert.ok(valid(withRef({ ...ref, id })), `${id} is still a reference`);
}

// One writer (ADR-007): the binding names service:run, and nothing else may.
assert.strictEqual(example.writer, 'service:run');
const noWriter = copy(example);
delete noWriter.writer;
assert.ok(!valid(noWriter), 'the writer is required');
assert.ok(!valid({ ...example, writer: 'service:actor' }), 'only service:run mints a revision');

// The rule the reference model below follows is the one the contract states.
const rule = contracts.schema(REF).description;
assert.ok(rule.includes('a change made from any revision but the one it holds is refused as a conflict'), 'the contract states the base-revision check');
assert.ok(rule.includes('removes or renumbers an attempt it holds, or makes an ended attempt current again, is refused'), 'the contract states that attempts only grow');

// Reference model. The writer (Run) alone mints revisions, one at a time: a change carries the revision it was
// made from, and the writer refuses it unless that is its head, refuses one that rewrites the attempt history,
// and fences allocation generations; every other service keeps a copy and applies by (workspace, key) only what
// the writer sent.
const WRITER = 'service:run';
const gensOf = (binding) => {
    const gens = new Map();
    for (const a of binding.attempts) gens.set(a.allocation.id, Math.max(gens.get(a.allocation.id) || 0, a.allocation.generation));
    return gens;
};
const stale = (heldBinding, incoming) => {
    const gens = gensOf(heldBinding);
    return incoming.attempts.some((a) => a.state === 'current' && a.allocation.generation < (gens.get(a.allocation.id) || 0));
};
const rewrites = (heldBinding, incoming) => heldBinding.attempts.some((a, i) => {
    const b = incoming.attempts[i];
    return !b || b.attempt !== a.attempt || (a.state === 'ended' && b.state !== 'ended');
});
function mint(head, change) {
    if (head.keys.includes(change.idempotency_key)) return { head, minted: null, why: 'repeat' };
    if (change.revision !== head.binding.revision) return { head, minted: null, why: 'conflict' };
    const next = { ...copy(change), writer: WRITER, revision: head.binding.revision + 1 };
    if (!valid(next)) return { head, minted: null, why: 'invalid' };
    if (rewrites(head.binding, next)) return { head, minted: null, why: 'rewrites history' };
    if (stale(head.binding, next)) return { head, minted: null, why: 'stale generation' };
    return { head: { binding: next, keys: [...head.keys, next.idempotency_key] }, minted: next };
}
function reconcile(held, incoming, from) {
    if (!valid(incoming)) return { held, applied: false, why: 'invalid' };
    if (from !== WRITER || incoming.writer !== WRITER) return { held, applied: false, why: 'not the writer' };
    if (!held) return { held: { binding: incoming, keys: [incoming.idempotency_key] }, applied: true };
    if (held.binding.workspace_id !== incoming.workspace_id) return { held, applied: false, why: 'other workspace' };
    if (held.keys.includes(incoming.idempotency_key)) return { held, applied: false, why: 'repeat' };
    if (incoming.revision <= held.binding.revision) return { held, applied: false, why: 'old revision' };
    if (stale(held.binding, incoming)) return { held, applied: false, why: 'stale generation' };
    return { held: { binding: incoming, keys: [...held.keys, incoming.idempotency_key] }, applied: true };
}
const applyAll = (held, list) => list.reduce((h, b) => reconcile(h, b, WRITER).held, held);
let r = reconcile(null, example, WRITER);
assert.ok(r.applied);
assert.strictEqual(reconcile(r.held, example, WRITER).why, 'repeat', 'the same key again changes nothing');
assert.strictEqual(reconcile(r.held, { ...example, idempotency_key: 'late', revision: 3 }, WRITER).why, 'old revision');
const zombie = copy(example);
zombie.revision = 5;
zombie.idempotency_key = 'worker-1:late-write';
zombie.attempts = [{ ...zombie.attempts[0], state: 'current', ended_at: null }];
assert.ok(valid(zombie), 'the late write is well formed');
assert.strictEqual(reconcile(r.held, zombie, WRITER).why, 'stale generation', 'a copy refuses a stale generation too');
assert.strictEqual(reconcile(null, zombie, 'service:bot').why, 'not the writer', 'a copy applies nothing another service sent');
assert.strictEqual(reconcile(r.held, { ...example, writer: 'service:bot', revision: 6, idempotency_key: 'bot:x' }, 'service:bot').why, 'invalid');

// Two changes at once, both made from revision 4 (Actor ends attempt 2, Bot adds an artifact): the writer
// mints the first and refuses the second as a conflict; Bot reads revision 5 and makes its change on top of it,
// so neither change is lost, and two copies that receive them in opposite orders hold the same binding.
let head = { binding: example, keys: [example.idempotency_key] };
const fromActor = copy(example);
fromActor.idempotency_key = 'actor:attempt-2:end';
fromActor.attempts[1].state = 'ended';
fromActor.attempts[1].ended_at = '2026-12-22T11:00:00Z';
const fromBot = copy(example);
fromBot.idempotency_key = 'bot:attempt-2:artifact';
fromBot.attempts[1].refs = [{ ...ref, owner: 'service:bot' }];
const m1 = mint(head, fromActor);
assert.strictEqual(mint(m1.head, fromBot).why, 'conflict', 'a change made from revision 4 cannot overwrite revision 5');
const fromBotAgain = copy(m1.minted);
fromBotAgain.idempotency_key = 'bot:attempt-2:artifact';
fromBotAgain.attempts[1].refs = [{ ...ref, owner: 'service:bot' }];
const m2 = mint(m1.head, fromBotAgain);
assert.ok(m1.minted && m2.minted);
assert.deepStrictEqual([m1.minted.revision, m2.minted.revision], [5, 6], 'one sequence of revisions, never two at 5');
assert.strictEqual(mint(m2.head, fromBotAgain).why, 'repeat', 'a retry after a timeout mints nothing new');
assert.strictEqual(mint(m2.head, fromBot).why, 'repeat', 'a retry of the refused first send mints nothing either');
const copyA = applyAll(reconcile(null, example, WRITER).held, [m1.minted, m2.minted]);
const copyB = applyAll(reconcile(null, example, WRITER).held, [m2.minted, m1.minted]);
assert.deepStrictEqual(copyA.binding, copyB.binding, 'every copy ends on the same binding whatever the order');
assert.strictEqual(copyA.binding.revision, 6);
assert.strictEqual(copyA.binding.attempts[1].state, 'ended', "Actor's end of attempt 2 is not lost to Bot's change");
assert.strictEqual(copyA.binding.attempts[1].refs.length, 1, "Bot's artifact is kept too");
head = m2.head;

// A worker that lost its allocation (generation 1, after generation 2 took over) sends a late write: the writer
// refuses it, so no copy can see it, whatever it received before. A copy that has only seen generation 1
// and then receives the current binding ends on generation 2.
const late = copy(zombie);
delete late.revision;
assert.strictEqual(mint(head, late).why, 'conflict', 'a write made from no revision is refused');
const lateFenced = copy(head.binding);
lateFenced.idempotency_key = 'worker-1:fenced';
lateFenced.attempts.push({ ...copy(example.attempts[1]), attempt: 3, allocation: { ...example.attempts[1].allocation, generation: 1 } });
assert.strictEqual(mint(head, lateFenced).why, 'stale generation', 'a worker that lost its allocation cannot write');
// The late worker read the head first, so its base revision passes: the attempt history still stops it, whatever
// allocation the attempt that replaced it runs on (here a new session, which the generation fence never sees).
const fresh = copy(head.binding);
fresh.attempts[1].allocation = { ...fresh.attempts[1].allocation, id: 'ses_01JFZ0B1B2C3D4E5F6G7H8J9KX', generation: 1 };
const freshHead = { binding: fresh, keys: [...head.keys] };
const revive = copy(fresh);
revive.idempotency_key = 'worker-1:revive';
revive.attempts = [{ ...revive.attempts[0], state: 'current', ended_at: null }];
assert.ok(valid({ ...revive, revision: 7 }), 'the reviving write is well formed');
assert.strictEqual(mint(freshHead, revive).why, 'rewrites history', 'a late write cannot revive an ended attempt and drop the next one');
const dropped = copy(fresh);
dropped.idempotency_key = 'worker-1:done';
dropped.attempts = [dropped.attempts[0]];
assert.strictEqual(mint(freshHead, dropped).why, 'rewrites history', 'a late write cannot drop the attempt that replaced it');
const reopened = copy(fresh);
reopened.idempotency_key = 'worker-2:reopen';
reopened.attempts[1].state = 'current';
reopened.attempts[1].ended_at = null;
assert.strictEqual(mint(freshHead, reopened).why, 'rewrites history', 'a late "running" cannot reopen an ended attempt');
const gen1 = copy(example);
gen1.revision = 3;
gen1.idempotency_key = 'actor:attempt-1:start';
gen1.attempts = [{ ...gen1.attempts[0], state: 'current', ended_at: null }];
const behind = applyAll(reconcile(null, gen1, WRITER).held, [m2.minted]);
assert.strictEqual(behind.binding.revision, 6);
assert.strictEqual(reconcile(reconcile(null, gen1, WRITER).held, zombie, 'worker-1').why, 'not the writer', 'the late write sent straight to a copy is refused');
const third = copy(head.binding);
third.idempotency_key = 'actor:attempt-3:start';
third.attempts.push({ ...copy(example.attempts[1]), attempt: 3, allocation: { ...example.attempts[1].allocation, generation: 3 } });
const fin = mint(head, third);
assert.ok(fin.minted, 'a new change made from the head under a new key is minted');
r = reconcile(copyA, fin.minted, WRITER);
assert.ok(r.applied, 'a newer revision from the writer applies');
assert.deepStrictEqual(r.held.binding.attempts.map((a) => a.state), ['ended', 'ended', 'current']);

// Published in the generated bundle and types.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
assert.ok(bundle.contracts[ID], 'the generated JSON Schema bundle carries the binding');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(dts.includes('RunWorkspaceBinding'), 'the generated types carry the binding');

console.log('run workspace binding: design-only binding, owned expiring references, one writer, convergent reconcile passed');
