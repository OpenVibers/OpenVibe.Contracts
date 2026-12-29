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
// preferred-view-membership: when a views list is supplied, preferred_view must be one of its
// members; a list that omits it (or an empty list) names a skin the place cannot be shown in.
{
    const base = { id: 'thr_01ARZ3NDEKTSV4RRFFQ69G5FAV', kind: 'channel', owner: { service: 'chat', type: 'channel', id: 'general' } };
    const views = schema.properties.preferred_view.enum;
    for (const preferred of views) {
        for (const list of [[], views.filter((v) => v !== preferred)]) {
            const r = contracts.validate(REF, { ...base, views: list, preferred_view: preferred });
            assert.equal(r.valid, false, `preferred-view-membership: views ${JSON.stringify(list)} with preferred_view '${preferred}' must fail`);
            checks++;
        }
        for (const list of [[preferred], views]) {
            const r = contracts.validate(REF, { ...base, views: list, preferred_view: preferred });
            assert.equal(r.valid, true, `preferred-view-membership: views ${JSON.stringify(list)} with preferred_view '${preferred}': ${JSON.stringify(r.errors)}`);
            checks++;
        }
        const alone = contracts.validate(REF, { ...base, preferred_view: preferred });
        assert.equal(alone.valid, true, `preferred-view-membership: preferred_view '${preferred}' without a views list: ${JSON.stringify(alone.errors)}`);
        checks++;
    }
    const exact = contracts.validate(REF, { ...base, views: ['feed'], preferred_view: 'forum' });
    assert.equal(exact.valid, false, "preferred-view-membership: views ['feed'] with preferred_view 'forum' must fail");
    checks++;
}

console.log(`thread-reference: ${checks} checks passed`);
