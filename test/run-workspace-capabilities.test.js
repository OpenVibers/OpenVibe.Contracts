'use strict';
// Plan 283 (keep workspace identity across views and worker attempts): the Run capabilities and the internal route
// that store and serve an Actor task's workspace binding, so Actor and Bot can each send their own part to Run, the
// binding's one writer. Planned only: Run serves neither yet, so they are not in Run's service manifest, name no
// schema (the binding contract is not released) and get no OpenAPI operation.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const ROUTE = '/internal/workspaces/:workspace_id/binding';
const write = c.capabilities.get('run.workspace.write');
const read = c.capabilities.get('run.workspace.read');

// ── Both are known (an unknown id is refused, so they ship before Run guards a route with them) ──
for (const [cap, method, permission, quota] of [[write, 'PUT', 'run:workspace:write', 'internal-write'], [read, 'GET', 'run:workspace:read', 'internal-read']]) {
    assert.ok(cap, `${method} ${ROUTE} has a capability`);
    assert.equal(cap.owner, 'run');
    assert.equal(cap.status, 'planned', `${cap.id} is planned: Run does not serve it yet`);
    assert.ok(cap.description.startsWith('PLANNED (plan 283)'), `${cap.id} says it is planned first`);
    assert.equal(cap.visibility, 'internal', `${cap.id} is service-to-service only, never an app or a person`);
    assert.deepEqual(cap.implementedBy, [`${method} ${ROUTE}`], `${cap.id} names its one internal route`);
    assert.deepEqual(cap.permissions, [permission]);
    assert.deepEqual(cap.resourceConstraints, ['owner'], `${cap.id} reaches only the binding's own person`);
    assert.equal(cap.quotaClass, quota);
    assert.deepEqual(cap.events, []);
    assert.ok(!cap.sensitive, `${cap.id} moves no money and sends nothing as the person`);
    assert.ok(!('inputSchema' in cap) && !('outputSchema' in cap), `${cap.id} names no schema until the binding contract is released`);
    assert.ok(c.validate('capabilities.capability@1', cap).valid, `${cap.id} is a valid capability`);
    assert.ok(!c.services.get('run').capabilities.includes(cap.id), `Run's manifest does not list ${cap.id} until it serves it`);
    assert.match(cap.description, /never an app's or a person's token/, `${cap.id} says no app or person token holds it`);
    assert.match(cap.description, /404 run\.workspace_not_found, never 403/, `${cap.id}: anyone else's workspace is 404`);
    assert.match(cap.description, /503 run\.workspace\.unavailable, never an empty binding/, `${cap.id}: a store that does not answer is never read as empty`);
    assert.match(cap.description, /Off until Run's RUN_WORKSPACE_BINDINGS switch is on; while it is off the route is 404\./, `${cap.id} stays off by default`);
}

// The planned binding contract (Contracts #590) checks that no manifest names it yet; these must not.
for (const id of ['run.workspace.write', 'run.workspace.read']) {
    const text = fs.readFileSync(path.join(ROOT, 'manifests', 'capabilities', `${id}.json`), 'utf8');
    assert.doesNotMatch(text, /run\.workspace-binding@/, `${id} does not name the unreleased binding contract`);
}

// ── Each holds only itself: reading never opens the write, and no other Run grant opens either ──
const allowed = (cap, id) => c.capabilities.check({ cap }, id).allowed;
assert.ok(allowed(['run.workspace.write'], 'run.workspace.write'));
assert.ok(allowed(['run.workspace.read'], 'run.workspace.read'));
assert.ok(!allowed(['run.workspace.read'], 'run.workspace.write'), 'reading never opens the write');
assert.ok(!allowed(['run.workspace.write'], 'run.workspace.read'), 'Bot writing its lease does not read the whole binding');
for (const other of ['run.session.read', 'run.session.control', 'run.job.admin', 'run.job.submit']) {
    assert.ok(!allowed([other], 'run.workspace.write') && !allowed([other], 'run.workspace.read'), `${other} opens no workspace`);
}

// ── Who sends which part, and the order the writer checks a change in ──
const d = write.description;
assert.match(d, /OpenVibe\.Actor opens and ends attempts/, 'Actor sends the attempts');
assert.match(d, /OpenVibe\.Bot sends the lease/, 'Bot sends the lease');
assert.match(d, /Run fills the allocation and the harness itself/, 'Run keeps its own links');
assert.match(d, /link whose owner is not the calling service is refused 403 run\.workspace\.not_your_part/, 'no service writes another one\'s link');
// Opening an attempt: every attempt of run.workspace-binding@1 carries an allocation (service:run), a lease (service:bot)
// and a harness (service:run), none of them Actor's. If the part rule alone applied, the attempt Actor opens would be 403
// and no attempt could ever be opened; the write must say who fills those links and keep the part rule for the rest.
const opening = /An attempt Actor opens names the Run allocation it runs on by id/.exec(d);
assert.ok(opening, 'the write says how Actor opens an attempt');
for (const link of [/allocation \(with the generation Run holds\)/, /its harness/, /its first lease \(the one Bot gave Run when it leased that allocation's desk\)/]) {
    assert.match(d.slice(opening.index), new RegExp(`Run fills that new attempt's [^.]*${link.source}`), `Run fills the new attempt's ${link.source}`);
}
assert.match(d, /replacing whatever the change put in them, so opening an attempt is never refused for links Actor does not own/, 'Actor\'s values for those links are never trusted and never a refusal');
assert.match(d, /an allocation Run does not hold for the binding's owner is 404 run\.workspace_not_found/, 'an attempt cannot name another person\'s allocation');
const partRule = /Any other change that adds or changes a link whose owner is not the calling service is refused 403/.exec(d);
assert.ok(partRule && partRule.index > opening.index, 'the part rule covers every change but the links Run fills for a new attempt');
assert.match(d, /Only OpenVibe\.Actor makes a workspace/, 'only Actor makes a workspace');
assert.match(d, /held by OpenVibe\.Actor and OpenVibe\.Bot,/, 'only Actor and Bot write');
assert.match(read.description, /held by OpenVibe\.Actor, OpenVibe\.Bot and OpenVibe\.Computer,/, 'Computer reads but does not write');
assert.match(d, /inside the transaction that writes the revision/, 'the owner is checked again right at the write');
const steps = [
    /the binding's owner is the person the caller names in X-OV-Subject/,
    /a key it already took for this workspace answers the binding that key made and changes nothing/,
    /the same key with a different change is 409 run\.workspace\.key_reused/,
    /a change made from any revision but the current one is 409 run\.workspace\.conflict/,
    /makes an ended attempt current again, is refused/,
    /an allocation generation lower than the one Run holds for that allocation is 409 run\.workspace\.stale_generation/,
    /Only then does Run mint the next revision/,
];
let at = -1;
for (const step of steps) {
    const m = step.exec(d);
    assert.ok(m, `the write says: ${step.source}`);
    assert.ok(m.index > at, `checked in order: ${step.source}`);
    at = m.index;
}
assert.match(read.description, /every task made before this\) is 404, never a binding with no attempts/, 'a task from before has no binding, not an empty one');
assert.match(read.description, /expires_at has passed is left out of the answer and is never followed/, 'an expired link is never served');

// ── Planned capabilities get no OpenAPI operation, so the route is not advertised before Run serves it ──
const built = c.openapi.buildOpenApi().docs.run;
assert.ok(built && built.paths, 'Run has an OpenAPI document');
assert.ok(!Object.keys(built.paths).some((p) => p.startsWith('/internal/workspaces')), 'the planned route is not in Run\'s OpenAPI');

console.log('run workspace capabilities: planned, internal, one part per service, checked in order');
