'use strict';
/**
 * live.agent-stream-state@3 (Contracts#555): the plays wipe state and pause fields a validating
 * desk polls. Without v3 the same payload is rejected whole by @2 (additionalProperties: false),
 * which is how the desk came to ignore both wipe and pause. Fails without v3: the @3 lookup
 * itself has nothing to validate against.
 */
const assert = require('node:assert/strict');
const contracts = require('../index.js');

const withPlays = require('../fixtures/live.agent-stream-state/valid/with-plays.json');
assert.strictEqual(contracts.validate('live.agent-stream-state@3', withPlays).valid, true, 'the v3 fixture validates under @3');
assert.strictEqual(contracts.validate('live.agent-stream-state@2', withPlays).valid, false, 'the same payload is rejected under @2 (the desk bug v3 fixes)');

const confirmed = { ...withPlays, plays: { wipe_requested_at: '2026-12-20T12:00:00.000Z', wiped_at: '2026-12-20T12:01:00.000Z' }, paused: false, paused_by: null, paused_by_role: null };
assert.strictEqual(contracts.validate('live.agent-stream-state@3', confirmed).valid, true, 'a confirmed wipe and unpaused state validate');

const bloated = { ...withPlays, plays: { wipe_requested_at: null, wiped_at: null, surprise: 1 } };
assert.strictEqual(contracts.validate('live.agent-stream-state@3', bloated).valid, false, 'plays stays closed: unknown fields still fail');

console.log('agent-stream-state v3: plays and pause validate under @3, rejected under @2');
