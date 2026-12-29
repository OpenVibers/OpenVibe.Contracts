'use strict';
// run.workspace-binding@1 1.1.0 (plan 283, design only): the window side of the workspace. views lists the windows
// attached to it, each with the attempt it shows, the service that keeps the window and a finite expiry. Every
// check runs against the real schema, catalog and generated files; nothing here copies the rule.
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

// A minor, still design only: nothing turns it on.
const entry = contracts.catalog.find((c) => c.id === ID);
assert.ok(entry, `${ID} is in the catalog`);
assert.strictEqual(entry.version, '1.1.0', 'views are an additive 1.1.0 field');
assert.strictEqual(entry.status, 'planned', 'the binding is still design only');
assert.strictEqual(entry.visibility, 'internal');

// A binding made before 1.1.0 has no views and still validates; an empty list is the same as none.
const before = read('valid/example.json');
assert.ok(!('views' in before), 'the 1.0.0 example has no views');
assert.ok(valid(before), 'a binding from before 1.1.0 is still valid');
assert.ok(valid({ ...before, views: [] }), 'no window attached');

const withViews = read('valid/with-views.json');
assert.ok(valid(withViews), 'a binding with two attached windows validates');
assert.deepStrictEqual(withViews.views.map((v) => v.attempt), [2, 1], 'a window may show the current attempt or an ended one');
for (const f of ['view-without-expiry.json', 'view-names-a-person.json', 'view-window-is-a-url.json']) {
    assert.ok(!valid(read(`invalid/${f}`)), `invalid/${f} is refused`);
}

const view = (patch) => { const x = copy(withViews); Object.assign(x.views[0], patch); return x; };
const without = (field) => { const x = copy(withViews); delete x.views[0][field]; return x; };

// Each view has a window id, the attempt it shows, an owner and a finite expiry.
for (const field of ['window_id', 'attempt', 'owner', 'expires_at']) {
    assert.ok(!valid(without(field)), `a view without ${field} is refused`);
    assert.ok(!valid(view({ [field]: null })), `a view with a null ${field} is refused`);
}
assert.ok(!valid(view({ expires_at: 'tomorrow' })), 'the expiry is a date-time');
assert.ok(!valid(view({ owner: 'user:usr_01JAB2C3D4E5F6G7H8J9K0MNPQ' })), 'a window is kept by a service, not a person');
assert.ok(!valid(view({ owner: 'computer' })), 'the owner names its service');

// A view carries no person and nothing else: a window of the binding's owner only.
for (const extra of [{ user: before.owner }, { viewer: 'usr_01JAB2C3D4E5F6G7H8J9K0MNPR' }, { url: 'cmp-1' }, { token: 'x' }, { state: 'open' }]) {
    assert.ok(!valid(view(extra)), `a view with ${Object.keys(extra)[0]} is refused`);
}

// The attempt is a try's number; the window id is an id, never a URL or a token.
assert.ok(!valid(view({ attempt: 0 })), 'attempts are numbered from 1');
assert.ok(!valid(view({ attempt: 33 })), 'no workspace has more than 32 attempts');
assert.ok(!valid(view({ attempt: '2' })), 'the attempt is a number');
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ sub: 'service:computer' })}.c2lnbmVk`;
for (const id of ['https://computer.example/w/7f3a?sig=abc', 'https:/computer.example/w/7f3a', '//computer.example/w',
    'WSS:relay.example/k', jwt, `win/${jwt}`, '', 'a b']) {
    assert.ok(!valid(view({ window_id: id })), `${id || 'an empty id'} is not a window id`);
}
for (const id of ['win_01JFZ0C1B2C3D4E5F6G7H8J9KM', 'desk-view/tab-3', 'ovrn:computer:cmp_01J0000000000000000000000A:window/1']) {
    assert.ok(valid(view({ window_id: id })), `${id} is a window id`);
}

// At most 32 views; a view never changes the attempt rules.
const many = copy(withViews);
many.views = Array.from({ length: 33 }, (_, i) => ({ ...withViews.views[0], window_id: `win-${i}` }));
assert.ok(!valid(many), 'at most 32 windows');
many.views.pop();
assert.ok(valid(many), '32 windows are allowed');
const twice = copy(withViews);
twice.views.push(copy(twice.views[0]));
assert.ok(!valid(twice), 'the same attach sent twice is one view, not two');
const twoCurrent = copy(withViews);
twoCurrent.attempts[0].state = 'current';
twoCurrent.attempts[0].ended_at = null;
assert.ok(!valid(twoCurrent), 'attaching windows does not allow a second current attempt');

// The rules the schema cannot hold are stated in the contract, for the writer and every copy.
const rule = contracts.schema(REF).description;
for (const words of [
    'attaching, closing or expiring it never starts, ends or changes an attempt',
    'A view carries no person',
    'name an attempt that is not in attempts',
    'name one window twice',
    'drops a view once its expires_at has passed',
    'a window it cannot look up counts as detached, never as attached',
    'views absent (a binding made before 1.1.0) means no window is attached',
    'a copy replaces its views with the binding\'s whenever it applies one',
    // Another account: a view names no person, so the writer takes a view only from the service that keeps the
    // window, and a reader looks the window up for the binding's owner; anyone else's window is detached.
    'takes a view that a change adds or changes only from the service the view names as its owner',
    'a reader looks a window up for the binding\'s owner only, so a window of anyone else counts as detached',
    // Changed while it waited: a view that expired after the change was made never refuses the change, so an
    // expiring window cannot block a worker's write to its attempt.
    'add or change a view whose expires_at has already passed',
    'never a reason to refuse the change, so a window that expires while a change waits never blocks a write to an attempt',
]) {
    assert.ok(rule.includes(words), `the contract states: ${words}`);
}
assert.ok(!rule.includes('or have an expires_at that has already passed'),
    'the writer does not refuse a change for a view that only expired while the change waited');

// Published in the generated bundle and types, as an optional list.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
const published = bundle.contracts[ID];
assert.ok(published, 'the bundle carries the binding');
assert.strictEqual(published.version, '1.1.0', 'the bundle carries 1.1.0');
assert.ok(JSON.stringify(published).includes('"views"'), 'the bundle carries views');
assert.ok(JSON.stringify(published).includes('never a reason to refuse the change'), 'the bundle carries the expiry rule');
assert.ok(!(published.schema || published).required?.includes('views'), 'views stay optional in the bundle');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('export interface RunWorkspaceBinding {');
const body = dts.slice(start, dts.indexOf('\n}\n', start));
assert.ok(dts.includes('/** run.workspace-binding@1.1.0 (owner: run) */'), 'the types carry 1.1.0');
assert.ok(/\n  views\?: \{\n[\s\S]*window_id: string;[\s\S]*attempt: number;[\s\S]*\}\[\];/.test(body), 'views is an optional list in the types');

console.log('run workspace binding views: optional 1.1.0 views, owned and expiring, no person, ids only passed');
