'use strict';
// Items free for everybody (OpenVibe.Inventory, 2026-12-28: the chat's own espeak voices can be worn by anyone): a
// definition says free: true, the instance a person takes is origin free, inventory.item.granted carries that origin,
// and an equip request names a definition instead of an instance. Additive only: every earlier body still validates.
const assert = require('assert');
const { validate } = require('..');
const fs = require('fs');
const path = require('path');
for (const name of ['inventory.definition', 'inventory.instance', 'inventory.item.granted', 'inventory.equip-request']) {
    for (const kind of ['valid', 'invalid']) {
        for (const file of fs.readdirSync(path.join(__dirname, '../fixtures', name, kind))) {
            const value = require(path.join(__dirname, '../fixtures', name, kind, file));
            assert.strictEqual(validate(name, value).valid, kind === 'valid', `${name}/${kind}/${file}`);
        }
    }
}
const VOICE = 'itd_01JZ00000000000000000002VC';
const INST = 'inv_01JZ00000000000000000001NV';
const req = (b) => validate('inventory.equip-request', { kind: 'live.voice', slot: 'voice', ...b }).valid;
assert.strictEqual(req({ instance_id: INST }), true, 'an instance, as before');
assert.strictEqual(req({ instance_id: null }), true, 'clearing the slot, as before');
assert.strictEqual(req({ definition_id: VOICE }), true, 'a definition');
assert.strictEqual(req({ definition_id: null }), false, 'a definition is named, never null: clearing is instance_id null');
assert.strictEqual(req({ instance_id: INST, definition_id: VOICE }), false, 'never both');
assert.strictEqual(req({}), false, 'one of them');
// Free never stands for a sale or a trade: those origins stay where they were and nothing else was added.
assert.deepStrictEqual(require('../contracts/inventory/instance.v1.json').properties.origin.enum, ['granted', 'earned', 'migrated', 'free', 'bought', 'traded']);
assert.deepStrictEqual(require('../contracts/events/payloads/inventory.item.granted.v1.json').properties.origin.enum, ['granted', 'earned', 'migrated', 'free']);
// The equip request's old shape (0.518.0) to the new one is not breaking: instance_id is no longer required, only one of two.
const { compare, problems } = require('../scripts/compat.js');
const before = {
    'inventory.equip-request': { type: 'object', required: ['kind', 'slot', 'instance_id'], additionalProperties: false, properties: { kind: { type: 'string' }, slot: { type: 'string' }, instance_id: { type: ['string', 'null'] } } },
};
for (const [id, old] of Object.entries(before)) compare(id, old, require('../contracts/inventory/equip-request.v1.json'), '');
assert.deepStrictEqual(problems, [], 'additive only');
console.log('inventory-free-items: free definitions, origin free and equip by definition validate; earlier bodies still do');
