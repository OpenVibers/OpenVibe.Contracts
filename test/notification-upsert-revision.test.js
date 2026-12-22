'use strict';
// network.notification-upsert-request@1 1.1.0 (plan card 09, ID-05): an optional producer revision, so Network can
// drop a repeated or late upsert/resolve and edit a notice in place without making it unread again.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ref = 'network.notification-upsert-request@1';
const ROOT = path.join(__dirname, '..');
const fixture = (kind, name) => require(`../fixtures/network.notification-upsert-request/${kind}/${name}.json`);
let n = 0;
function check(value, valid, label) {
    const result = contracts.validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (!valid) assert.ok(result.errors.some(e => e.path === '/revision'), `${label}: the error names /revision`);
    n++;
}

const entry = contracts.catalog.find(c => c.id === 'network.notification-upsert-request');
assert.equal(entry.version, '1.1.0', 'an additive field is a minor version');
const schema = contracts.schema(ref);
assert.deepEqual(schema.required, ['key'], 'revision stays optional');
assert.match(schema.description, /REVISION \(1\.1\.0/);

// 1.0.0 bodies without a revision still pass unchanged.
check(fixture('valid', 'upsert-by-subject'), true, 'upsert without revision');
check(fixture('valid', 'resolve'), true, 'resolve without revision');

// Two consecutive changes of one event carry increasing revisions; a resolve may carry one too.
const edit = fixture('valid', 'edit-with-revision');
check(edit, true, 'edit with revision 2');
check({ ...edit, revision: 3, title: 'Kim goes live at 9 pm' }, true, 'a later edit');
check({ user_id: 42, key: edit.key, state: 'resolved', revision: 4 }, true, 'resolve with revision');
for (const revision of [1, 1734816000000, Number.MAX_SAFE_INTEGER]) check({ ...edit, revision }, true, `revision ${revision}`);

// Only a whole number from 1 up to the largest exact JSON integer.
check(fixture('invalid', 'revision-zero'), false, 'revision 0');
for (const revision of [-1, 1.5, '2', null, true, [], {}, Number.MAX_SAFE_INTEGER + 1]) {
    check({ ...edit, revision }, false, `revision ${JSON.stringify(revision)}`);
}

// The generated TypeScript type carries it as optional.
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('/** network.notification-upsert-request@1.1.0 (owner: network) */');
assert.ok(start >= 0, 'generated TypeScript names version 1.1.0');
const block = dts.slice(start, dts.indexOf('\n}\n', start));
assert.match(block, /\n\s+revision\?: number;/, 'generated TypeScript has revision?: number');

// The generated Network API binds each of the four network.notifications.push routes to its own schemas, so a client
// discovers revision on the keyed upsert and resolve; the old unkeyed wildcard (push schemas only) is gone. The grant
// itself is unchanged: one capability, the same permission, visibility, quota class and token scope on every route.
const cap = require('../manifests/capabilities/network.notifications.push.json');
const api = require('../generated/openapi/network.json');
assert.deepEqual([cap.id, cap.owner, cap.status, cap.visibility, cap.permissions, cap.resourceConstraints, cap.quotaClass],
    ['network.notifications.push', 'network', 'active', 'internal', ['notifications:write'], ['none'], 'notify'], 'the grant is unchanged');
assert.ok(!api.paths['/internal/notifications/*'], 'no wildcard operation in the Network API');
const routes = {
    push: ['network.notification-push-request.v1', 'network.notification-push-result.v1'],
    'push-bulk': ['network.notification-push-request.v1', 'network.notification-push-result.v1'],
    upsert: ['network.notification-upsert-request.v1', 'network.notification-upsert-result.v1'],
    resolve: ['network.notification-upsert-request.v1', 'network.notification-upsert-result.v1'],
};
assert.deepEqual(cap.implementedBy, Object.keys(routes).map(r => `POST /internal/notifications/${r}`), 'the manifest names the four routes');
const component = (ref) => ref.replace('#/components/schemas/', '');
for (const [route, [input, output]] of Object.entries(routes)) {
    const op = api.paths[`/internal/notifications/${route}`]?.post;
    assert.ok(op, `POST /internal/notifications/${route} is an operation`);
    assert.deepEqual(op['x-openvibe-capabilities'], ['network.notifications.push'], `${route}: the same capability`);
    assert.deepEqual(op.security, [{ openvibeToken: ['network.notifications.push'] }], `${route}: the same token scope`);
    assert.equal(op['x-openvibe-quota-class'], 'notify', `${route}: the same quota class`);
    assert.equal(op.requestBody.required, true, `${route}: a body is required`);
    assert.equal(component(op.requestBody.content['application/json'].schema.$ref), input, `${route}: request ${input}`);
    assert.equal(component(op.responses['2XX'].content['application/json'].schema.$ref), output, `${route}: answer ${output}`);
}
const published = api.components.schemas['network.notification-upsert-request.v1'];
assert.equal(published.properties.revision.type, 'integer', 'the published upsert/resolve body carries revision');
assert.ok(!published.required.includes('revision'), 'revision stays optional in the published body');

// The keyed answers Network sends today (server/internal/routes.js) validate; push answers do not stand in for them.
const result = 'network.notification-upsert-result@1';
const keyed = { id: '6f1c2a7e-3b4d-4c5e-8f90-1a2b3c4d5e6f', user_id: 42, key: 'stream-no-sound:ch_demo', state: 'active' };
for (const [body, valid, label] of [
    [{ ok: true, notification: keyed, created: true }, true, 'upsert created'],
    [{ ok: true, notification: { ...keyed, count: 2, is_read: 1 }, created: false }, true, 'upsert updated in place'],
    [{ ok: true, notification: { ...keyed, state: 'resolved', resolved_at: '2026-12-21 18:05:00' } }, true, 'resolve'],
    [{ ok: true, skipped: 'muted', key: keyed.key }, true, 'muted'],
    [{ ok: true, skipped: 'unavailable' }, true, 'category off or actor blocked'],
    [{ ok: true, skipped: true, reason: 'User has category disabled' }, false, 'a push skip'],
    [{ ok: true, sent: 1, total: 1 }, false, 'a push-bulk answer'],
    [{ ok: true, notification: { ...keyed, key: undefined } }, false, 'a row without its key'],
]) assert.equal(contracts.validate(result, JSON.parse(JSON.stringify(body))).valid, valid, `${result}: ${label}`);

console.log(`network.notification-upsert-request@1 revision: ${n} validation cases passed; four notification routes bound in the Network API`);
