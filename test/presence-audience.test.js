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
console.log('presence audience: all checks passed');
