'use strict';
/**
 * The agents' bus message (plan-agent-bus-1219.md): one line of the bus store, with the type and that
 * type's fields. The bus CLI writes these lines; the relay delivers them to the agent they name.
 *   node test/agent-bus-contracts.test.js
 */
const assert = require('assert');
const contracts = require('..');

const ID = 'agent.bus-message@1';
const AT = 1766300000.123;
const PREFIX = { handoff: 'han', ask: 'ask', answer: 'ans', review: 'rev', blocker: 'blo', beacon: 'bea', claim: 'cla' };
const msg = (type, over) => Object.assign({ id: PREFIX[type] + '_1a2b3c4d', at: AT, from: 'minimax', to: 'dot', type }, over || {});

const handoff = msg('handoff', { goal: 'the bus answers a review by id', done: 'the CLI lands it',
    next: 'the reviewer answers with a verdict', files: ['tools/ovbus.py'], pr: 'OpenVibe.Agents#231' });
assert.equal(contracts.validate(ID, handoff).valid, true, 'a hand-off carries the context pack');

const ask = msg('ask', { text: 'which revision does the AI track stamp?', pr: 'OpenVibe.MediaHub#692' });
assert.equal(contracts.validate(ID, ask).valid, true, 'a question');

const answer = msg('answer', { text: 'the Live revision from the same snapshot', ask: ask.id });
assert.equal(contracts.validate(ID, answer).valid, true, 'an answer names the question it answers');

const review = msg('review', { pr: 'OpenVibe.Live#1609', focus: 'the turns: entry' });
assert.equal(contracts.validate(ID, review).valid, true, 'a review request with what to look at');

const verdict = msg('answer', { text: 'SHIP: the entry is opt-in and the test fails without it', review: review.id });
assert.equal(contracts.validate(ID, verdict).valid, true, 'the reviewer answers a review request');

const blocker = msg('blocker', { to: 'claude', text: 'Live main red on home-pulse tests blocks #1585', pr: 'OpenVibe.Live#1585' });
assert.equal(contracts.validate(ID, blocker).valid, true, 'a blocker');

const beacon = msg('beacon', { to: 'all', text: 'speeding up Run tests', pr: 'OpenVibe.Run#489' });
assert.equal(contracts.validate(ID, beacon).valid, true, 'a beacon');

const claim = msg('claim', { to: 'all', repo: 'OpenVibe.Media', paths: ['server/timelines/service.js'], minutes: 120, why: 'M-12 storyboard' });
assert.equal(contracts.validate(ID, claim).valid, true, 'a claim takes the paths');

// what the bus refuses
assert.equal(contracts.validate(ID, msg('handoff', { goal: 'g' })).valid, false, 'a hand-off needs its next step');
assert.equal(contracts.validate(ID, msg('answer', { text: 'x' })).valid, false, 'an answer names what it answers');
assert.equal(contracts.validate(ID, msg('ask', { text: 'x', type: 'gossip' })).valid, false, 'the type is one of the bus types');
assert.equal(contracts.validate(ID, msg('ask', { text: 'x', nope: 1 })).valid, false, 'no fields the bus does not know');
assert.equal(contracts.validate(ID, msg('ask', { text: 'x', id: 'ask_ZZZ' })).valid, false, 'the id is the bus id shape');

console.log('agent bus message: all checks passed');
