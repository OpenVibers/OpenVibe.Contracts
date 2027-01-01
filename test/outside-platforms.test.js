'use strict';
// The outside platforms the contracts name are Twitch, Kick and YouTube. A closed list (chat.tts_defaults' sources)
// holds exactly those and OpenVibe's own chat, and refuses an unknown platform as it always did. An open platform field
// (the chat archive's filters and rows, the archive removal request) takes the ones that stay and still takes an
// unknown platform: Chat answers it with no rows, so an older caller never gets a validation error.
const assert = require('node:assert/strict');
const contracts = require('..');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const STAY = ['twitch', 'kick', 'youtube'];
const UNKNOWN = 'someplatform';

// chat.tts_defaults: which relayed platforms are read aloud. A closed list.
const tts = contracts.modules.get('chat.tts_defaults');
const sources = tts.schema.properties.sources;
assert.deepEqual(Object.keys(sources.properties).sort(), ['native', ...STAY].sort()); checks++;
ok(sources.additionalProperties === false, 'the sources list stays closed');
ok(tts.version === 2, 'chat.tts_defaults stays v2: every record Live writes today still fits');
for (const p of ['native', ...STAY]) {
    ok(contracts.modules.validateData('chat.tts_defaults', { sources: { [p]: false } }).valid, `${p} can be muted`);
}
ok(contracts.modules.validateData('chat.tts_defaults', { send: true, volume: 60, sources: { native: true, twitch: false, kick: false, youtube: true } }).valid, 'what Live\'s chat panel writes');
ok(!contracts.modules.validateData('chat.tts_defaults', { sources: { [UNKNOWN]: false } }).valid, 'an unknown platform is refused, as before');

// The open platform fields: every staying platform and an unknown one validate.
const open = [
    ['chat.archive-request@1', (p) => ({ scope: 'relay', platform: p })],
    ['chat.archive-request@1', (p) => ({ name: 'SomeViewer', platform: p })],
    ['chat.archive-search-request@1', (p) => ({ q: 'hello', scope: 'relay', platform: p, relayChannel: 'somestreamer' })],
    ['chat.archive-removal-request@1', (p) => ({ person: 'SomeViewer', reason: 'mine', platform: p })],
];
for (const [id, body] of open) {
    for (const p of [...STAY, 'yt', UNKNOWN]) {
        const v = contracts.validate(id, body(p));
        ok(v.valid, `${id} takes platform ${p}: ${JSON.stringify(v.errors)}`);
    }
}
const row = (p) => ({
    ref: 'l42', source: 'log', scope: 'relay', roomId: null, serverId: null,
    relayChannel: { platform: p, id: '9747', name: 'somestreamer' },
    author: { kind: 'relay', name: 'SomeViewer', platform: p },
    text: 'a public line', timestamp: '2026-12-18 05:45:07', editedAt: null, replyToRef: null,
});
for (const p of [...STAY, UNKNOWN]) {
    const v = contracts.validate('chat.archive-message@1', row(p));
    ok(v.valid, `a relay log row from ${p} validates: ${JSON.stringify(v.errors)}`);
}

// The descriptions name only the platforms that stay.
const msg = contracts.schema('chat.archive-message').properties.relayChannel.properties;
ok(msg.platform.description === 'twitch, kick or youtube.', 'a relay channel is on Twitch, Kick or YouTube');
ok(msg.id.description.includes('(Twitch, Kick or YouTube channel)'), 'a relay channel id is a Twitch, Kick or YouTube channel');
const removal = contracts.schema('chat.archive-removal-request').properties.platform;
ok(removal.description.includes('(twitch, kick, youtube)'), 'a relayed name comes from Twitch, Kick or YouTube');
for (const id of ['chat.archive-request', 'chat.archive-search-request']) {
    const s = contracts.schema(id);
    ok(s.properties.platform.description.includes('canonicalized like moderation (yt is youtube)'), `${id}: yt is the one short name`);
    ok(s.properties.relayChannel.description.includes('(Twitch, Kick or YouTube channel)'), `${id}: a relay channel is on Twitch, Kick or YouTube`);
}
ok(/\(chat\.twitch, chat\.kick\)/.test(contracts.schema('network.route').description), 'a route is named like chat.twitch or chat.kick');

console.log(`outside-platforms: ${checks} checks passed`);
