'use strict';
// chat.event-request@1 describes what Chat's POST /internal/chat/events accepts. Chat refuses the call frames
// (its own call server pushes them), the vibe-coding steps (its own feeds send them) and the user target, and Live
// no longer sends any of them, so the contract refuses them too (a recorded correction against v0.490.0).
//   node test/chat-event-retired-frames.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ref = 'chat.event-request@1';
const ROOT = path.join(__dirname, '..');
const RETIRED = ['voice-channels', 'vibe-coding', 'vc-call-invite', 'vc-call-response'];
let n = 0;
function check(value, valid, label) {
    const result = contracts.validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    n++;
}

// Each retired frame, in the shape and to the target the old contract accepted it, is now refused.
const call = { channelId: 'vc-abc', channelName: 'Lounge', fromUserId: 3, fromUsername: 'host', fromDisplayName: null, fromAvatarUrl: null, createdAt: 1759600000000 };
check({ key: 'k:call:inv', target: { kind: 'user', id: 15 }, frame: { type: 'vc-call-invite', ...call } }, false, 'call invite to one person');
check({ key: 'k:call:res', target: { kind: 'user', id: 3 }, frame: { type: 'vc-call-response', ...call, status: 'accepted' } }, false, 'call response to one person');
check({ key: 'k:voice', target: { kind: 'all', id: null }, frame: { type: 'voice-channels', channels: [] } }, false, 'voice channel list to everyone');
check({ key: 'k:vibe', target: { kind: 'stream', id: 42 }, frame: { type: 'vibe-coding', managed_stream_id: 7, event: {} } }, false, 'vibe-coding step to a stream');

// The user target is gone for every frame, not only the call frames.
check({ key: 'k:user', target: { kind: 'user', id: 5 }, frame: { type: 'system', message: 'hi' } }, false, 'a notice to one person');
check({ key: 'k:user:null', target: { kind: 'user', id: null }, frame: { type: 'update' } }, false, 'a user target without an id');

// The example that used to be valid is now an invalid example.
check(require('../fixtures/chat.event-request/invalid/call-invite.json'), false, 'the call-invite fixture');
assert.ok(!fs.existsSync(path.join(ROOT, 'fixtures/chat.event-request/valid/call-invite.json')), 'no valid call-invite example is left');

// Every frame Chat still accepts passes as before.
check({ key: 'k:sys', target: { kind: 'global', id: null }, frame: { type: 'system', message: 'hello' } }, true, 'a global notice');
check({ key: 'k:restart', target: { kind: 'all', id: null }, frame: { type: 'server_restart', message: 'soon' } }, true, 'a restart notice to everyone');
check({ key: 'k:alert', target: { kind: 'channel', id: 77 }, frame: { type: 'alert', streamerId: 77, streamId: null, kind: 'goal' } }, true, 'a goal alert');
check({ key: 'k:sound', target: { kind: 'stream', id: 42 }, frame: { type: 'channel-sound', streamId: 42, command: 'airhorn' } }, true, 'a channel sound');
check({ key: 'k:queue', target: { kind: 'owner-streams', id: 9 }, frame: { type: 'media_queue_update', state: {} } }, true, 'media queue state');
for (const name of fs.readdirSync(path.join(ROOT, 'fixtures/chat.event-request/valid'))) {
    check(require(`../fixtures/chat.event-request/valid/${name}`), true, `valid fixture ${name}`);
}

// The published schema and the capability no longer offer the retired frames or the user target.
const schema = contracts.schema(ref);
assert.ok(!schema.properties.target.properties.kind.enum.includes('user'), 'no user target kind');
for (const t of RETIRED) assert.ok(!schema.properties.frame.properties.type.enum.includes(t), `no ${t} frame type`);
const cap = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/capabilities/chat.event.publish.json'), 'utf8'));
assert.doesNotMatch(cap.description, /call invites|one person/, 'the capability no longer promises call invites to one person');
const corrected = JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/corrections.json'), 'utf8')).corrections;
assert.ok(corrected.some(c => c.id === 'chat.event-request' && c.base === 'v0.491.0'), 'the narrowing is a recorded correction against the newest release');
n += RETIRED.length + 3;

console.log(`chat event retired frames: ${n} checks passed`);
