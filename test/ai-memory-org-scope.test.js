'use strict';
// Plan 240: the `org:<slug>` memory scope (1.1.0 of ai.memory-export@1, ai.memory-item@1, ai.memory-result@1 and
// ai.memory-write-request@1). An organization's memory is exported and deleted on its own (`?scope=org:<slug>`), and
// every place a memory scope is written accepts exactly the same three forms, so an org item the store keeps can be
// answered, exported and imported again.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const IDS = ['ai.memory-export', 'ai.memory-item', 'ai.memory-result', 'ai.memory-write-request'];
const fixture = (id, kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', id, kind, `${name}.json`), 'utf8'));
let n = 0;
function check(ref, value, valid, label) {
    const result = contracts.validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    n++;
}

// An additive scope is a minor version of each contract.
for (const id of IDS) assert.equal(contracts.catalog.find(c => c.id === id).version, '1.1.0', `${id} is 1.1.0`);

// The twin paths: every `scope` the four schemas declare has one and the same pattern.
const scopes = [];
(function walk(node, where) {
    if (!node || typeof node !== 'object') return;
    if (node.properties && node.properties.scope) scopes.push([where, node.properties.scope.pattern]);
    for (const [k, v] of Object.entries(node)) walk(v, `${where}/${k}`);
})(Object.fromEntries(IDS.map(id => [id, contracts.schema(`${id}@1`)])), '');
// ai.memory-result@1's items and item reuse ai.memory-item@1 by $ref, so they are checked below, not here.
assert.equal(scopes.length, 6, `six scope fields: ${scopes.map(s => s[0]).join(', ')}`);
const PATTERN = '^(user|project:[a-z0-9][a-z0-9._-]{0,63}|org:[a-z0-9][a-z0-9._-]{0,63})$';
for (const [where, pattern] of scopes) assert.equal(pattern, PATTERN, `${where} has the shared scope pattern`);

const good = ['user', 'project:openvibe-ai', 'org:acme', 'org:a', 'org:acme.eu', 'org:acme_labs-2', `org:a${'b'.repeat(63)}`];
const bad = ['org:', 'org', 'org:/srv/acme', 'org:../acme', 'org:.acme', 'org:-acme', 'org:Acme', 'org:acme/web', 'org:*',
    'org:acme ', ' org:acme', 'org:acme\n', 'org:acme:web', 'organization:acme', 'orgs:acme', 'ORG:acme', `org:a${'b'.repeat(64)}`,
    'user:org:acme', 'project:org:acme', 'org:acme|user', '', null, 7];

// Each scope, in each place it can be written.
const exportItem = (scope) => ({ text: 'Releases go out on Tuesdays.', kind: 'procedure', scope, source: 'know' });
const baseExport = { format: 'openvibe.memory-export@1', version: 1, exported_at: '2026-12-23T09:30:00.000Z' };
const item = fixture('ai.memory-item', 'valid', 'item');
const places = [
    ['ai.memory-export@1', (scope) => ({ ...baseExport, items: [exportItem(scope)] }), 'export item'],
    ['ai.memory-export@1', (scope) => ({ ...baseExport, scope, items: [] }), 'export file scope'],
    ['ai.memory-item@1', (scope) => ({ ...item, scope }), 'item'],
    ['ai.memory-result@1', (scope) => ({ items: [{ ...item, scope }], count: 1 }), 'result items'],
    ['ai.memory-result@1', (scope) => ({ item: { ...item, scope } }), 'result item'],
    ['ai.memory-result@1', (scope) => ({ profile: { scope, text: 'Plans first.', items_hash: 'a'.repeat(64), built_at: '2026-12-23T09:30:00.000Z' } }), 'result profile'],
    ['ai.memory-write-request@1', (scope) => ({ items: [{ text: 'Plans first.', scope }] }), 'write batch item'],
    ['ai.memory-write-request@1', (scope) => ({ scope }), 'write patch'],
];
for (const [ref, make, label] of places) {
    for (const s of good) check(ref, make(s), true, `${label} accepts ${JSON.stringify(s)}`);
    for (const s of bad) check(ref, make(s), false, `${label} refuses ${JSON.stringify(s)}`);
}

// The fixtures: an organization's export, an org item, and the two refused org scopes.
const orgExport = fixture('ai.memory-export', 'valid', 'org-scope');
check('ai.memory-export@1', orgExport, true, 'the org export fixture');
assert.ok(orgExport.items.every(i => i.scope === orgExport.scope), 'a limited file holds only its scope');
check('ai.memory-item@1', fixture('ai.memory-item', 'valid', 'org-scope'), true, 'the org item fixture');
check('ai.memory-export@1', fixture('ai.memory-export', 'invalid', 'org-path-scope'), false, 'an org scope that is a path');
check('ai.memory-export@1', fixture('ai.memory-export', 'invalid', 'org-without-slug'), false, 'an org scope with no slug');

// A file limited to one scope holds only that scope's items: every other valid scope, in any position and on repeat,
// is refused, so a file labelled `org:acme` cannot carry a personal note or another organization's note to that team.
const mixed = fixture('ai.memory-export', 'invalid', 'org-mixed-scope');
const mixedResult = contracts.validate('ai.memory-export@1', mixed);
assert.equal(mixedResult.valid, false, 'the mixed-scope fixture is refused');
assert.deepEqual(mixedResult.errors, [{ path: '/items/1/scope', message: 'must equal the file scope' }], 'it names the stray item');
n++;
const limited = (fileScope, itemScopes) => ({ ...baseExport, scope: fileScope, items: itemScopes.map(exportItem) });
for (const other of good.filter(s => s !== 'org:acme')) {
    check('ai.memory-export@1', limited('org:acme', [other]), false, `an org:acme file refuses a ${other} item`);
    check('ai.memory-export@1', limited('org:acme', [other, other]), false, `an org:acme file refuses ${other} twice`);
    check('ai.memory-export@1', limited('org:acme', ['org:acme', other]), false, `an org:acme file refuses ${other} after its own`);
    check('ai.memory-export@1', limited(other, ['org:acme']), false, `a ${other} file refuses an org:acme item`);
}
check('ai.memory-export@1', limited('org:acme', ['org:acme', 'org:acme']), true, 'an org:acme file of org:acme items');
check('ai.memory-export@1', limited('user', ['user']), true, 'a user file of user items');
check('ai.memory-export@1', limited('org:acme', []), true, 'an empty org:acme file');
// A whole export names no scope and still holds every scope.
check('ai.memory-export@1', { ...baseExport, items: ['user', 'project:openvibe-ai', 'org:acme'].map(exportItem) }, true, 'a whole export of mixed scopes');

// Born before 1.1.0: a whole export with no top-level scope, and the earlier fixtures, still pass unchanged.
const exportSchema = contracts.schema('ai.memory-export@1');
assert.deepEqual(exportSchema.required, ['format', 'version', 'exported_at', 'items'], 'the file scope stays optional');
for (const name of ['export', 'minimal']) check('ai.memory-export@1', fixture('ai.memory-export', 'valid', name), true, `1.0.0 ${name}`);
check('ai.memory-item@1', item, true, '1.0.0 item');
check('ai.memory-write-request@1', fixture('ai.memory-write-request', 'valid', 'batch'), true, '1.0.0 batch');
check('ai.memory-result@1', fixture('ai.memory-result', 'valid', 'items'), true, '1.0.0 result');

// The routes and the grant rule are written where consumers read them.
assert.match(exportSchema.description, /export\?scope=user\|project:<slug>\|org:<slug>/, 'the export names ?scope=');
assert.match(contracts.schema('ai.memory-write-request@1').description, /DELETE \/api\/v1\/memory\/items\?scope=/, 'delete by scope');
assert.match(contracts.schema('ai.memory-item@1').properties.scope.description, /only when its memory grant names that exact scope/);
const read = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/capabilities/ai.memory.read.json'), 'utf8'));
assert.match(read.description, /org:<slug> only when the grant names that exact scope, never from a project, a namespace or a wildcard/);

// The generated TypeScript carries 1.1.0 and the optional file scope.
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('/** ai.memory-export@1.1.0 (owner: ai) */');
assert.ok(start >= 0, 'generated TypeScript names ai.memory-export 1.1.0');
assert.match(dts.slice(start, dts.indexOf('\n}\n', start)), /\n\s+scope\?: string;/, 'generated TypeScript has scope?: string');

console.log(`ai-memory-org-scope: ${n} checks passed`);
