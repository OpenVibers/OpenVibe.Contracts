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

console.log(`network.notification-upsert-request@1 revision: ${n} validation cases passed`);
