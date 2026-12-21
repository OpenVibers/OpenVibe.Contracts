'use strict';
/**
 * The public chat archive removal request (plan-public-chat-1218.md, the removal section): what a person sends
 * to have one message, or every message under a name, taken down from the archive.
 *   node test/chat-archive-removal-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ID = 'chat.archive-removal-request@1';
const ROOT = path.join(__dirname, '..');
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/chat.archive-removal-request', kind, name), 'utf8'));
const V = (value) => contracts.validate(ID, value).valid;

// the fixtures the repo checks
assert.equal(V(fixture('valid', 'message.json')), true, 'a guest asks for one message to come down');
assert.equal(V(fixture('valid', 'person.json')), true, 'a relayed user asks for the messages under a name');
assert.equal(V(fixture('invalid', 'unknown-reason.json')), false, 'the reason is one the plan names');
assert.equal(V(fixture('invalid', 'not-an-archive-ref.json')), false, 'a message is named by its archive ref');
assert.equal(V(fixture('invalid', 'no-target.json')), false, 'a request says what it is about');
assert.equal(V(fixture('invalid', 'two-targets.json')), false, 'a request is about one message or one name, never both');
assert.equal(V(fixture('invalid', 'empty-email.json')), false, 'an empty address is not an address');
assert.equal(V(fixture('invalid', 'empty-profile-url.json')), false, 'an empty profile link is not a link');
assert.equal(V(fixture('invalid', 'empty-proof.json')), false, 'an empty proof is not a proof');

// what the request must say
assert.equal(V({ ref: 'c12345', reason: 'mine' }), true, 'the smallest request: what and why');
assert.equal(V({ ref: 'c12345' }), false, 'a request says why');
assert.equal(V({ reason: 'mine' }), false, 'a request says what it is about');
assert.equal(V({ ref: 'c12345', person: 'RobotStreamer', reason: 'mine' }), false, 'one target, never two');
assert.equal(V({ ref: '', reason: 'mine' }), false, 'a ref is never empty');
assert.equal(V({ person: '', reason: 'mine' }), false, 'a name is never empty');

// a message is named by its archive ref, a person by the name the archive shows
assert.equal(V({ ref: 'r7', reason: 'mine' }), true, 'a room message ref');
assert.equal(V({ ref: 'l9', reason: 'mine' }), true, 'a relay log ref');
assert.equal(V({ ref: 'C12345', reason: 'mine' }), true, 'Chat accepts the ref in either case');
assert.equal(V({ ref: 'x12', reason: 'mine' }), false, 'not an archive ref');
assert.equal(V({ ref: 'c12345678901234567', reason: 'mine' }), false, 'a ref is not endless');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine' }), true, 'a name is a name');

// why it should come down: the four the plan names, under the words Chat uses
for (const reason of ['mine', 'about_me', 'private', 'illegal']) {
    assert.equal(V({ ref: 'c12345', reason }), true, 'the reason ' + reason);
}
assert.equal(V({ ref: 'c12345', reason: 'because' }), false, 'a reason that is not one of the four');
assert.equal(V({ ref: 'c12345', reason: 'private_information' }), false, 'the reason is the word Chat accepts');

// the words, if there are any
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'It names my address.' }), true, 'a note is allowed');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(500) }), true, 'Chat keeps five hundred characters of note');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(501) }), false, 'one character more than Chat keeps');

// how staff reach the person, when staff have to
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: {} }), false, 'a contact says something');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { proof: 'a code in my bio' } }), true, 'proof is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'https://twitch.tv/x' } }), true, 'a profile link is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'person@example.org' } }), true, 'an address is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'not-an-address' } }), false, 'an address that is not one is refused');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'twitch.tv/x' } }), false, 'a profile link without a scheme is refused');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'person@example.org', proof: '' } }), false, 'an empty proof is refused even beside a good address');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { proof: '   ' } }), false, 'a proof of spaces is not a proof');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: '   ' } }), false, 'an address of spaces is not an address');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', platform: 'twitch' }), true, 'the platform a relayed name comes from');

// nothing else about the person
assert.equal(V({ ref: 'c12345', reason: 'mine', account_id: 'usr_1' }), false, 'no account id');
assert.equal(V({ ref: 'c12345', reason: 'mine', ip: '203.0.113.7' }), false, 'no address of the machine');
assert.equal(V({ ref: 'c12345', reason: 'mine', subject: 'usr_1' }), false, 'the request names nobody');
assert.equal(V({ ref: 'c12345', reason: 'mine', contact: { email: 'person@example.org', token: 'x' } }), false, 'a contact carries nothing else');

console.log('chat archive removal request: all checks passed');
