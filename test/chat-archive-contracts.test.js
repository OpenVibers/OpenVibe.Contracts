'use strict';
/**
 * The public chat archive's search request (plan-public-chat-1218, piece 3): the request metadata a caller may
 * send to GET /api/v1/archive/search. It carries the relay scope and the relay channel, the same as the plain
 * listing request, so a caller that searches the relay logs asks for them the way it lists them - and every
 * combination the archive route refuses is refused here too, so the contract never hands a caller a request the
 * service answers with an error. The message ref and the person ref are the path inputs of the direct lookup
 * routes, not of the search.
 *
 * The verdicts below are Chat's, recorded from that revision (origin/main 97a18c8, server/archive/api.js:151-174)
 * and not computed here: the route's answer to each fixture is the one written down, and this schema's answer is
 * the one that is checked against it.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const id = 'chat.archive-search-request';
const dir = path.join(ROOT, 'fixtures', id);

// The fixtures: every valid one validates, and the search words are required.
for (const f of fs.readdirSync(path.join(dir, 'valid')).filter((x) => x.endsWith('.json'))) {
    const doc = require(path.join(dir, 'valid', f));
    const v = contracts.validate(id + '@1', doc);
    assert.equal(v.valid, true, f + ': ' + JSON.stringify(v.errors));
}
assert.equal(contracts.validate(id + '@1', require(path.join(dir, 'invalid', 'no-q.json'))).valid, false, 'the search words are required');

const relay = require(path.join(dir, 'valid', 'relay.json'));
assert.equal(relay.scope, 'relay', 'the relay scope is the external log only');
assert.equal(relay.platform, 'kick', 'the relay platform says which one');
assert.equal(relay.relayChannel, 'somestreamer', 'one platform channel of that log');

// The direct lookup routes keep their own refs; the search does not carry them.
assert.equal(contracts.validate('chat.archive-request@1', { id: 'l1234' }).valid, true, 'a relay message ref opens a message');
assert.equal(contracts.validate('chat.archive-request@1', { id: 'x1234' }).valid, false, 'an unknown ref kind is refused');

// The combinations Chat's archive route refuses, recorded from that revision and refused here too.
const refused = [
    ['a relay channel without the relay scope', { q: 'hello', relayChannel: 'somestreamer' }],
    ['a relay channel without a platform', { q: 'hello', scope: 'relay', relayChannel: 'somestreamer' }],
    ['a relay channel with a blank platform', { q: 'hello', scope: 'relay', platform: '  ', relayChannel: 'somestreamer' }],
    ['a blank relay channel', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: '  ' }],
    ['a relay channel over 120 characters', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: 'r'.repeat(121) }],
    ['the relay scope with a room filter', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: 'somestreamer', roomSlug: 'room' }],
    ['the relay scope with a server slug', { q: 'hello', scope: 'relay', serverSlug: 'server' }],
    ['the global scope with a room filter', { q: 'hello', scope: 'global', roomSlug: 'room' }],
    ['the global scope with a channel slug', { q: 'hello', scope: 'global', serverSlug: 'server', channelSlug: 'chan' }],
    ['the channel scope with a room filter', { q: 'hello', scope: 'channel', roomSlug: 'room' }],
    ['the channel scope with a relay channel', { q: 'hello', scope: 'channel', relayChannel: 'somestreamer' }],
    ['a room slug with a server slug', { q: 'hello', roomSlug: 'room', serverSlug: 'server' }],
    ['a channel slug without a server slug', { q: 'hello', channelSlug: 'chan' }],
    ['a Live channel without the channel scope', { q: 'hello', channel: 'live-user' }],
    ['the channel scope with a Live channel', { q: 'hello', scope: 'channel', channel: 'live-user' }],
    ['search words that hold no word', { q: '   ' }],
    ['a message ref in the search', { q: 'hello', id: 'l1234' }],
    ['a person ref in the search', { q: 'hello', name: 'someone' }],
];
for (const [what, doc] of refused) {
    const v = contracts.validate(id + '@1', doc);
    assert.equal(v.valid, false, what + ' is refused: ' + JSON.stringify(doc));
}

// The combinations Chat's archive route accepts, recorded from that revision and accepted here too.
const allowed = [
    ['the relay scope with a platform and a channel', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: 'somestreamer' }],
    ['the room scope with a room slug', { q: 'hello', scope: 'room', roomSlug: 'room' }],
    ['a server slug with a channel slug', { q: 'hello', scope: 'room', serverSlug: 'server', channelSlug: 'chan' }],
    ['the global scope alone', { q: 'hello', scope: 'global' }],
    ['a platform without the relay scope', { q: 'hello', platform: 'kick' }],
    ['a blank channel slug names no channel', { q: 'hello', channelSlug: '' }],
    ['the global scope with a platform', { q: 'hello', scope: 'global', platform: 'kick' }],
];
for (const [what, doc] of allowed) {
    const v = contracts.validate(id + '@1', doc);
    assert.equal(v.valid, true, what + ' is allowed: ' + JSON.stringify(v.errors));
}

// The same fixtures through both validators: Chat's archive route (origin/main 97a18c8,
// server/archive/api.js:151-174) and this schema must answer the same way. The route's verdict is the one written
// down here, taken from that revision; the schema's verdict is computed.
const parity = [
    ['the relay scope with a platform and a channel', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: 'somestreamer' }, true],
    ['a platform without a scope', { q: 'hello', platform: 'kick' }, true],
    ['the global scope with a platform', { q: 'hello', scope: 'global', platform: 'kick' }, true],
    ['the room scope with a room slug', { q: 'hello', scope: 'room', roomSlug: 'room' }, true],
    ['the room scope with a platform - Chat accepts it and answers no rows, because a platform turns the room rows off', { q: 'hello', scope: 'room', roomSlug: 'room', platform: 'kick' }, true],
    ['a server slug with a channel slug', { q: 'hello', scope: 'room', serverSlug: 'server', channelSlug: 'chan' }, true],
    ['the global scope alone', { q: 'hello', scope: 'global' }, true],
    ['a room slug with a server slug', { q: 'hello', roomSlug: 'room', serverSlug: 'server' }, false],
    ['a channel slug without a server slug', { q: 'hello', channelSlug: 'chan' }, false],
    ['a relay channel without the relay scope', { q: 'hello', relayChannel: 'somestreamer' }, false],
    ['a relay channel without a platform', { q: 'hello', scope: 'relay', relayChannel: 'somestreamer' }, false],
    ['the relay scope with a room filter', { q: 'hello', scope: 'relay', platform: 'kick', relayChannel: 'somestreamer', roomSlug: 'room' }, false],
    ['the global scope with a room filter', { q: 'hello', scope: 'global', roomSlug: 'room' }, false],
    ['the channel scope', { q: 'hello', scope: 'channel' }, false],
    ['a Live channel name', { q: 'hello', channel: 'live-user' }, false],
    ['a blank channel slug names no channel', { q: 'hello', channelSlug: '' }, true],
    ['a blank channel slug with the global scope', { q: 'hello', scope: 'global', channelSlug: '' }, false],
];
for (const [what, doc, routeAccepts] of parity) {
    const v = contracts.validate(id + '@1', doc);
    assert.equal(v.valid, routeAccepts, what + ': Chat ' + (routeAccepts ? 'accepts' : 'refuses') + ' it, and so does the schema');
}

// The published text says what the route does with the platform: the filter travels with the rows of every
// scope (Chat filters the global chat rows by their source platform), and not only with the relay scope.
const published = contracts.schema(id + '@1');
assert.ok(!/only for the relay scope/.test(published.description), 'the published description does not narrow the platform filter to the relay scope');
assert.ok(/every scope/.test(published.description), 'the published description says the platform filter travels with every scope');
assert.ok(!/^Relay platform filter/.test(published.properties.platform.description), 'the published platform field is not a relay-only filter');
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated', 'json-schema', 'bundle.json'), 'utf8'));
assert.equal(bundle.contracts[id].schema.description, published.description, 'the published bundle carries the same description');
assert.equal(bundle.contracts[id].schema.properties.platform.description, published.properties.platform.description, 'the published bundle carries the same platform text');

console.log('chat.archive-search-request@1: the search words, the relay scope, the combinations the archive route refuses and the parity with it');
