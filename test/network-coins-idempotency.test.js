'use strict';
// network.coins-change-request@1 and network.coins-transfer-request@1 list every refusal Network's
// /internal/coins/credit|debit|transfer answers. Network keys the coin ledger by app and key (OpenVibe.Network #1793):
// a key the same app already used for another person, amount or direction is 409 { error: idempotency_mismatch } with
// no balance and nothing moved. A caller reading only the contract must see that 409 beside insufficient_funds, in the
// schema, in the published artifacts and in the capability manifests, so it does not read the 409 as "not enough coins".
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const bundle = read('generated/json-schema/bundle.json');
const openapi = read('generated/openapi/network.json');
const types = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');

const REQUESTS = {
    'network.coins-change-request': ['network.coins.credit', 'network.coins.debit'],
    'network.coins-transfer-request': ['network.coins.transfer'],
};

const refusals = (text) => text.slice(text.indexOf('Refusals are'));

for (const [id, caps] of Object.entries(REQUESTS)) {
    const schema = c.schema(`${id}@1`);
    assert.ok(schema, `${id}@1 resolves`);

    // The refusal list names the 409, says it carries no balance, and says nothing moves.
    const list = refusals(schema.description);
    assert.match(list, /409 \{ error: insufficient_funds, balance \}/, `${id}: insufficient_funds is still listed`);
    assert.match(list, /409 \{ error: idempotency_mismatch \} with no balance/, `${id}: idempotency_mismatch is listed with no balance`);
    assert.match(list, /nothing moves/, `${id}: a mismatch moves nothing`);

    // The key itself says it is per app and what a reuse answers.
    const key = schema.properties.idempotency_key.description;
    assert.match(key, /^Unique per app and mutation/, `${id}: the key is unique per app`);
    assert.match(key, /409 idempotency_mismatch/, `${id}: the key names the mismatch`);
    assert.match(key, /400 missing_idempotency_key/, `${id}: a missing key is still 400`);

    // The published artifacts carry the same words (npm run generate was run).
    assert.deepStrictEqual(bundle.contracts[id].schema, schema, `${id}: bundle.json matches the schema`);
    assert.strictEqual(openapi.components.schemas[`${id}.v1`].description, schema.description, `${id}: openapi matches the schema`);
    assert.ok(types.includes(schema.description), `${id}: index.d.ts matches the schema`);

    // Each capability that takes this body names the mismatch too, so the manifest and the schema agree.
    for (const cap of caps) {
        const m = c.capabilities.get(cap);
        assert.ok(m, `${cap} exists`);
        assert.strictEqual(m.inputSchema, `${id}@1`, `${cap} takes ${id}@1`);
        assert.match(m.description, /409 idempotency_mismatch/, `${cap}: the manifest names idempotency_mismatch`);
    }
}

// The transfer names its receiving half, the second row the key is checked against.
assert.match(c.schema('network.coins-transfer-request@1').description, /<key>:in, the receiving half/);

// The body shape is unchanged: the valid fixtures still pass and the invalid ones still fail.
for (const id of Object.keys(REQUESTS)) {
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(ROOT, 'fixtures', id, kind);
        for (const f of fs.readdirSync(dir)) {
            const r = c.validate(`${id}@1`, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
            assert.strictEqual(r.valid, kind === 'valid', `${id} ${kind}/${f}: ${JSON.stringify(r.errors)}`);
        }
    }
}

console.log('network coins idempotency: change and transfer requests, their artifacts and capabilities list 409 idempotency_mismatch');
