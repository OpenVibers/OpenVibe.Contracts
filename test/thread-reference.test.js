'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const ID = 'common.thread-reference';
const REF = `${ID}@1`;

let checks = 0;
const entry = contracts.catalog.find((c) => c.id === ID);
assert.ok(entry, `${ID} is registered in catalog.json`);
checks++;
assert.equal(entry.schema, 'common/thread-reference.v1.json', `${ID} catalog schema path`);
checks++;
const schema = contracts.schema(REF);
assert.equal(schema.$id, 'https://openvibe.network/contracts/common/thread-reference.v1.json', `${REF} $id matches its path`);
checks++;
const kindPattern = new RegExp(schema.properties.kind.pattern);
assert.ok(kindPattern.test('channel') && kindPattern.test('stream-room'), 'kind pattern covers channel and stream-room joins');
checks++;

for (const kind of ['valid', 'invalid']) {
    const dir = path.join(ROOT, 'fixtures', ID, kind);
    const list = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    assert.ok(list.length > 0, `${ID} has ${kind} fixtures`);
    checks++;
    for (const f of list) {
        const value = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        const r = contracts.validate(REF, value);
        assert.equal(r.valid, kind === 'valid', `${ID} ${kind}/${f}: ${r.valid ? 'passed' : JSON.stringify(r.errors)}`);
        checks++;
    }
}
console.log(`thread-reference: ${checks} checks passed`);
