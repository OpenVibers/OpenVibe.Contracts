'use strict';
/**
 * The public chat archive's search request (plan-public-chat-1218, piece 3): the request metadata a caller may
 * send to GET /api/v1/archive/search. It carries the relay scope and the relay message ref, the same as the plain
 * listing request, so a caller that searches the relay logs asks for them the way it lists them.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const id = 'chat.archive-search-request';
const dir = path.join(ROOT, 'fixtures', id);

for (const f of fs.readdirSync(path.join(dir, 'valid')).filter((x) => x.endsWith('.json'))) {
    const doc = require(path.join(dir, 'valid', f));
    const v = contracts.validate(id + '@1', doc);
    assert.equal(v.valid, true, f + ': ' + JSON.stringify(v.errors));
}

const relay = require(path.join(dir, 'valid', 'relay.json'));
assert.equal(relay.scope, 'relay', 'the relay scope is the external log only');
assert.equal(relay.platform, 'rs', 'the relay platform says which one');
assert.equal(relay.relayChannel, 'robot-1', 'one platform channel of that log');
assert.equal(contracts.validate('chat.archive-request@1', { id: 'l1234' }).valid, true, 'a relay message ref opens a message');
assert.equal(contracts.validate('chat.archive-request@1', { id: 'x1234' }).valid, false, 'an unknown ref kind is refused');