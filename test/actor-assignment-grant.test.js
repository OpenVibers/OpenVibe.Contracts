'use strict';
// actor.assignment@1 1.1.0 grant (plan 246): each node of the assignment tree can say what it may use, its tools,
// its files and its own budget, and nodes written before the field stay valid.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validate, catalog } = require('..');

const ROOT = path.join(__dirname, '..');
const ref = 'actor.assignment@1';
const legacy = require('../fixtures/actor.assignment/valid/child.json');
const example = require('../fixtures/actor.assignment/valid/child-with-grant.json');

function check(value, valid, label) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
}
function withGrant(grant) {
    const node = structuredClone(example);
    node.grant = grant;
    return node;
}
const good = { tools: ['read_file'], files: ['src'], budget_usd: 0.01 };

const entry = (catalog.contracts || catalog).find((c) => c.id === 'actor.assignment');
assert.equal(entry.version, '1.1.0', 'an additive field is a minor');

check(legacy, true, 'a node from before the field');
assert.ok(!Object.hasOwn(legacy, 'grant'));
check(example, true, 'a child holding some tools, files and a budget');
check(withGrant({ tools: null, files: null, budget_usd: null }), true, 'a node that holds what its parent held');
check(withGrant({ tools: [], files: [], budget_usd: 0 }), true, 'a node that holds nothing');
check(withGrant({ ...good, files: ['.'] }), true, 'the whole work');
check(withGrant({ ...good, files: ['.github/workflows', 'a..b/c', 'docs/...'] }), true, 'dots inside a name are fine');
check(withGrant({ ...good, tools: ['mcp:github.search', 'run-tests'] }), true, 'namespaced tool names');

// The grant shape, strictly.
check(withGrant({ tools: ['read_file'], files: ['src'] }), false, 'the budget part is always present');
check(withGrant({ ...good, approvals: 'all' }), false, 'no other part');
check(withGrant(['read_file']), false, 'a grant is an object');
check(withGrant({ ...good, budget_usd: -0.01 }), false, 'a budget is 0 or more');
check(withGrant({ ...good, budget_usd: '0.01' }), false, 'a budget is a number');
check(withGrant({ ...good, tools: ['read file'] }), false, 'a tool name has no spaces');
check(withGrant({ ...good, tools: ['x'.repeat(129)] }), false, 'a tool name is at most 128 characters');
check(withGrant({ ...good, tools: ['read_file', 'read_file'] }), false, 'each tool is named once');
check(withGrant({ ...good, tools: Array.from({ length: 501 }, (_, i) => `t${i}`) }), false, 'at most 500 tools');
check(withGrant({ ...good, files: ['src', 'src'] }), false, 'each file is named once');
check(withGrant({ ...good, files: Array.from({ length: 65 }, (_, i) => `f${i}`) }), false, 'at most 64 files');
check(withGrant({ ...good, files: [`${'d/'.repeat(150)}x`] }), false, 'a path is at most 300 characters');

// Files never leave the work: no absolute path, no '..', no backslash or control character, one plain form.
for (const bad of ['/etc/passwd', '..', '../up', 'src/..', 'src/../../secrets', 'src\\..\\x', 'C:\\x', 'a\nb', '',
    './src', 'src/', 'src//lib', 'src/./lib']) {
    check(withGrant({ ...good, files: [bad] }), false, `the file ${JSON.stringify(bad)}`);
}

// Every fixture agrees with the schema, so the suite's fixture check covers the grant too.
for (const kind of ['valid', 'invalid']) {
    const dir = path.join(ROOT, 'fixtures/actor.assignment', kind);
    for (const name of fs.readdirSync(dir).filter((f) => f.includes('grant'))) {
        check(JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')), kind === 'valid', `fixture ${kind}/${name}`);
    }
}

// The published artifacts show the grant: the bundled schema, the TypeScript type and Actor's API answer.
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
assert.ok(JSON.stringify(bundle).includes('"budget_usd"'), 'the bundle carries the grant');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const type = dts.slice(dts.indexOf('/** actor.assignment@1.1.0'), dts.indexOf('/** actor.assignment-tree@'));
assert.ok(type.length > 0 && /grant\?:/.test(type) && /budget_usd:/.test(type), 'the TypeScript type has an optional grant');
const api = fs.readFileSync(path.join(ROOT, 'generated/openapi/actor.json'), 'utf8');
assert.ok(api.includes('"budget_usd"'), "Actor's API answer shows the grant");

console.log('actor-assignment-grant: ok');
