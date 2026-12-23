'use strict';
// Plan item 20 (Keep private presence accurate across OpenVibe): who may see a person's online status is chosen
// by the person seen. Network answers only for the people they follow or are mutual friends with, never for
// someone they blocked; following them, or sharing a DM with them (anyone can open one), is not enough.
// The three places a consumer reads that rule from must say so, and none may still promise the old
// "the asker follows or has a DM with" audience, which let a stranger follow their way into anyone's status.
const assert = require('assert');
const c = require('..');

const capability = c.capabilities.get('network.presence.read');
const texts = {
    'network.presence@1': c.schema('network.presence@1').description,
    'network.presence-list-result@1': c.schema('network.presence-list-result@1').description,
    'network.presence.read': capability && capability.description,
};
for (const [id, text] of Object.entries(texts)) {
    assert.ok(typeof text === 'string' && text.length > 0, `${id} has a description`);
    assert.ok(!/(asker|that person) follows or has a DM/i.test(text), `${id} no longer grants presence to whoever the asker follows or DMs`);
    assert.match(text, /mutual friends?\b/i, `${id} names mutual friends`);
    assert.match(text, /DM/, `${id} says a DM alone is not enough`);
    assert.match(text, /block/i, `${id} says a block hides the blocker`);
}
// A description-only correction is a patch on the same @1 contract: the shape is untouched.
for (const id of ['network.presence', 'network.presence-list-result']) {
    const entry = c.catalog.find((e) => e.id === id);
    assert.strictEqual(entry && entry.version, '1.0.1', `${id} is 1.0.1`);
}

// The twin texts: every other place in this package that states who may see a person's presence must agree.
// Chat's DM peer read (chat.dm.peers.read, chat.dm-peers-result@1) still said "presence is visible to people
// someone follows or has a DM with", and ADR-005's amendment 3 still said the DM part of the rule is read from
// Chat and that a follower gets the state. A consumer reading any of them would still grant the old audience.
const fs = require('fs');
const path = require('path');
const retired = /follows? or (?:has|have|shares?) a DM|DM part of the rule|presence privacy rule|a follower gets/i;
const found = [];
const walk = (node, where) => {
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
        if (k === 'description' && typeof v === 'string' && retired.test(v)) found.push(where);
        else walk(v, `${where}/${k}`);
    }
};
for (const entry of c.catalog) walk(c.schema(`${entry.id}@${entry.version.split('.')[0]}`), `schema ${entry.id}`);
for (const m of c.capabilities.manifests) if (retired.test(m.description || '')) found.push(`capability ${m.id}`);
const adr = fs.readFileSync(path.join(__dirname, '..', 'docs', 'adr', 'ADR-005-realtime.md'), 'utf8');
const amendment3 = adr.slice(adr.indexOf('## Amendment 3'));
// The original bullet stays as history, directly followed by its dated update; nothing else may keep the old rule.
const withoutHistory = amendment3.replace(/answers only for people the asker follows or has a DM with[\s\S]*?\*Updated 2026-12-22 \(plan item 20\):\*/, '');
if (retired.test(withoutHistory)) found.push('ADR-005 amendment 3');
assert.deepStrictEqual(found, [], `these still state the retired presence audience: ${found.join(', ')}`);
const peers = c.catalog.find((e) => e.id === 'chat.dm-peers-result');
assert.strictEqual(peers && peers.version, '1.0.1', 'chat.dm-peers-result is 1.0.1');
console.log('presence audience: no twin text keeps the old rule');
