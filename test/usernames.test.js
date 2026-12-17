'use strict';
const assert = require('node:assert/strict');
const { usernames, validate } = require('..');
const { normalizeUsername, displayUsername } = usernames;
const event = require('../fixtures/network.username.changed/valid/example.json');
const status = require('../fixtures/network.username-status/valid/example.json');

for (const value of [' Ana', 'Ana ', 'A na', 'A.ne', 'A-ne', 'Ａna', 'Kevin', 'A\nna', 'An\u200ba', 'Ana\n', 'ab', 'x'.repeat(25), ['Ana'], null]) {
    assert.equal(normalizeUsername(value), null);
}
assert.equal(normalizeUsername('aa', { min_length: 2, max_length: 24 }), null);
assert.equal(validate('network.username-status@1', { ...status, replayed: true }).valid, true);
const change = { ...require('../fixtures/network.username-change/valid/example.json') };
delete change.confirm;
assert.equal(validate('network.username-change@1', change).valid, true);
assert.equal(validate('network.username-recovery@1', { ...change, username: undefined }).valid, false);
assert.equal(normalizeUsername('AB_3'), 'ab_3');
assert.equal(normalizeUsername('abc', { min_length: 4, max_length: 24 }), null);
assert.equal(displayUsername('evan', 'EVan'), 'EVan');
assert.equal(displayUsername('evan', 'Ivan'), 'evan');
assert.equal(displayUsername('kevin', 'Kevin'), 'kevin');
assert.equal(validate('network.username.changed@1', { ...event, display_name: 'unrelated' }).valid, false);
assert.equal(validate('network.username-status@1', { ...status, reservations: [{ username: 'prior', expires_at: null }] }).valid, true);
assert.equal(validate('network.username-status@1', { ...status, policy: { ...status.policy, max_length: 1 } }).valid, false);
assert.equal(validate('network.username-resolution@1', { ...require('../fixtures/network.username-resolution/valid/example.json'), display_name: 'Other' }).valid, false);
console.log('username syntax, canonical pairs, no arbitrary labels, private reservation shape: ok');
