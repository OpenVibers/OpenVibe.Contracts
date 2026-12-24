'use strict';
// actor.assignment@1's effective level (plan 246, OpenVibe.Actor#902): a child runs at most at its parent's
// level, so an agent's own standing level never lifts a hand-off above what its line was granted. The schema,
// the generated artifacts and every example tree have to say so.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { schema, validate } = require('..');

const ROOT = path.resolve(__dirname, '..');
const node = schema('actor.assignment@1');
const ORDER = node.properties.effective_level.enum;

assert.match(node.description, /capped at the parent's level/, 'the schema says a child is capped at its parent');
assert.doesNotMatch(node.description, /the higher of the agent's own level and the one inherited/, 'the old "higher of" rule is gone');
assert.match(node.properties.effective_level.description || '', /capped at the parent's level/, 'the field says it too');
// OpenVibe.Actor's ensureForTask caps a routine's root at the level of the person who made the routine
// (levels.minLevel): a `full` task under a routine made at `ask` runs at `ask`, below its own level.
assert.match(node.description, /a routine's root is capped at the level of the person who made the routine/, 'the schema says a routine\'s root can run below its own level');
console.log('  ok  actor.assignment@1 says the effective level is capped at the parent\'s level');

const generated = ['generated/json-schema/bundle.json', 'generated/openapi/actor.json', 'generated/typescript/index.d.ts']
    .map((f) => [f, fs.readFileSync(path.join(ROOT, f), 'utf8')]);
for (const [f, text] of generated) {
    assert.ok(text.includes('The level this node\'s steps run at. On a child it is capped at the parent\'s level.'), `${f} carries the field's wording`);
    assert.ok(!text.includes('EFFECTIVE_LEVEL the level its steps run at: the higher of the agent\'s own level'), `${f} still has the old wording`);
}
console.log('  ok  the bundle, the Actor OpenAPI and the TypeScript type carry the new wording');

// The examples follow the rule: a root is at least its own level (but a routine's root may be capped below it),
// a child is never above its parent.
const rank = (level) => { const i = ORDER.indexOf(level); assert.ok(i >= 0, `unknown level ${level}`); return i; };
const read = (dir) => {
    const at = path.join(ROOT, 'fixtures', dir, 'valid');
    return fs.readdirSync(at).filter((f) => f.endsWith('.json')).map((f) => [`${dir}/${f}`, JSON.parse(fs.readFileSync(path.join(at, f), 'utf8'))]);
};
let checked = 0;
for (const [name, n] of read('actor.assignment')) {
    assert.ok(validate('actor.assignment@1', n).valid, name);
    if (n.parent === null && n.origin !== 'routine') { assert.ok(rank(n.effective_level) >= rank(n.level), `${name}: a root runs below its own level`); checked++; }
}
// The capped routine root, as Actor stores it, is a valid example.
const routineRoot = read('actor.assignment').find(([f]) => f.endsWith('/routine-root-capped.json'));
assert.ok(routineRoot, 'the capped routine root example is there');
assert.equal(routineRoot[1].origin, 'routine');
assert.ok(rank(routineRoot[1].effective_level) < rank(routineRoot[1].level), 'the routine root example runs below its own level');
for (const dir of ['actor.assignment-tree', 'actor.assignment-cancel-result']) {
    for (const [name, body] of read(dir)) {
        const nodes = [body.assignment, ...(body.children || body.cancelled || [])];
        const byId = new Map(nodes.map((n) => [n.id, n]));
        for (const n of nodes) {
            if (n.parent === null && n.origin !== 'routine') { assert.ok(rank(n.effective_level) >= rank(n.level), `${name}: root ${n.id} runs below its own level`); checked++; continue; }
            const parent = byId.get(n.parent);
            if (!parent) continue;
            assert.ok(rank(n.effective_level) <= rank(parent.effective_level),
                `${name}: child ${n.id} runs at ${n.effective_level}, above its parent's ${parent.effective_level}`);
            checked++;
        }
    }
}
assert.ok(checked >= 4, `only ${checked} example nodes were checked`);
console.log(`  ok  ${checked} example nodes follow the rule: no child above its parent's level`);
