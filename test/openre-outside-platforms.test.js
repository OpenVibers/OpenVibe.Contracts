'use strict';
// One system for every outside platform (design-openre-one-system): the words OpenRestream, Live and Chat share.
// OpenRestream's proposals (docs/capabilities-proposal/ on its main, claude/chat-lines-in-and-out, claude/ban-once,
// claude/everybody-plays, claude/one-system-second-step) and Live #2261's live.openre.feed.write, with the schemas
// this repository asks of every active capability.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const valid = (ref, value, msg) => { const r = contracts.validate(ref, value); assert.equal(r.valid, true, `${msg}: ${JSON.stringify(r.errors)}`); checks++; };
const invalid = (ref, value, msg) => { assert.equal(contracts.validate(ref, value).valid, false, msg); checks++; };
const entry = (id) => contracts.catalog.find((c) => c.id === id);
const cap = (id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/capabilities', `${id}.json`), 'utf8'));
const U = '01JAB2C3D4E5F6G7H8J9K0MNPQ';

const EVENTS = ['openre.chat.message', 'openre.chat.deleted', 'openre.chat.status', 'openre.poll.started', 'openre.poll.result'];
const SHAPES = ['openre.chat-feed-event', 'openre.chat-lines-request', 'openre.chat-lines-result', 'openre.chat-say-request', 'openre.chat-say-result', 'openre.chat-moderate-request', 'openre.chat-moderate-result'];
const LIVE = ['live.openre-feed-move-request', 'live.openre-feed-move-result'];

// Catalog, owners and fixtures.
for (const id of EVENTS) ok(entry(id) && entry(id).owner === 'openre' && entry(id).status === 'active' && entry(id).schema === `events/payloads/${id}.v1.json`, `${id} is an active openre event payload`);
for (const id of SHAPES) ok(entry(id) && entry(id).owner === 'openre' && entry(id).schema === `openre/${id.slice(7)}.v1.json`, `${id} is in the catalog, owned by openre`);
for (const id of LIVE) ok(entry(id) && entry(id).owner === 'live' && entry(id).schema === `live/${id.slice(5)}.v1.json`, `${id} is in the catalog, owned by live`);
for (const id of [...EVENTS, ...SHAPES, ...LIVE]) {
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(ROOT, 'fixtures', id, kind);
        const files = fs.readdirSync(dir).filter((x) => x.endsWith('.json'));
        ok(files.length > 0, `${id} has ${kind} fixtures`);
        for (const f of files) {
            const r = contracts.validate(`${id}@1`, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
            assert.equal(r.valid, kind === 'valid', `${id} ${kind}/${f}: ${JSON.stringify(r.errors)}`);
            checks++;
        }
    }
}

// The payloads as OpenRestream proposed them, a line knows if it is our echo.
const where = { session_id: `ses_${U}`, stream_id: `std_${U}`, destination_id: `dst_${U}`, platform: 'kick', room: 'somestreamer' };
ok(contracts.schema('openre.chat.message@1').required.includes('echo'), 'a relayed line always says whether OpenRestream wrote it');
const line = { ...where, id: 'k-1', text: 'hi', writer: { id: '1', login: 'a', name: 'A', color: null, picture: null, owner: false, badges: [] }, emotes: [], reply_to: null, born_at: '2027-01-01T20:00:00.000Z', echo: false };
valid('openre.chat.message@1', line, 'a Kick line');
invalid('openre.chat.message@1', { ...line, text: 'x'.repeat(501) }, 'a line is at most 500 characters');
invalid('openre.chat.deleted@1', { ...where, ids: [], writer: null, all: true, text: 'gone' }, 'a deletion carries no text');
for (const id of ['openre.poll.started', 'openre.poll.result']) {
    const poll = { poll_id: `pol_${U}`, stream_id: `std_${U}`, question: 'Q?', state: 'open', options: [{ n: 1, label: 'a', votes: 0 }, { n: 2, label: 'b', votes: 0 }], total: 0, by_platform: { twitch: 0 }, ends_at: '2027-01-01T20:05:00.000Z', ended_at: null };
    valid(`${id}@1`, poll, `${id}: a poll`);
    invalid(`${id}@1`, { ...poll, voters: ['a'] }, `${id}: never who voted`);
    invalid(`${id}@1`, { ...poll, options: Array.from({ length: 11 }, (_, i) => ({ n: (i % 10) + 1, label: 'x', votes: 0 })) }, `${id}: at most 10 options`);
}

// Every platform of the one list (OpenRestream's catalogue, GET https://openre.stream/api/v1/platforms): a platform id,
// never a fixed list, so a new chat reaches OpenVibe.Chat without a release here. A Telegram group is a chat place.
const PLATFORM = '^[a-z][a-z0-9-]{1,39}$';
const CHAT_SHAPES = ['openre.chat.message', 'openre.chat.deleted', 'openre.chat.status'];
const at = (o, p) => p.reduce((x, k) => x[k], o);
const platformAt = [
    ...CHAT_SHAPES.map((id) => [id, ['properties', 'platform']]),
    ['openre.chat-feed-event', ['anyOf', 0, 'properties', 'platform']], // its deleted and status are the events' own
    ['openre.chat-moderate-request', ['properties', 'person', 'items', 'properties', 'platform']],
    ['openre.chat-moderate-result', ['properties', 'places', 'items', 'properties', 'platform']],
    ['openre.chat-moderate-result', ['properties', 'suggestions', 'items', 'properties', 'platform']],
    ['openre.chat-moderate-result', ['properties', 'undo', 'oneOf', 1, 'properties', 'person', 'items', 'properties', 'platform']],
];
for (const [id, p] of platformAt) {
    const s = at(contracts.schema(`${id}@1`), p);
    eq([s.type, s.pattern, s.enum], ['string', PLATFORM, undefined], `${id} ${p.join('.')}: a platform id, no fixed list`);
    ok(s.description.includes('GET https://openre.stream/api/v1/platforms') && /no fixed list/i.test(s.description), `${id} ${p.join('.')}: says where the list is`);
}
const chats = ['twitch', 'kick', 'youtube', 'owncast', 'peertube', 'goodgame', 'rumble', 'telegram', 'zap-stream', 'twitcasting', 'discord'];
for (const platform of chats) {
    valid('openre.chat.message@1', { ...line, platform }, `a ${platform} line`);
    valid('openre.chat.status@1', { ...where, platform, state: 'connected', error: null }, `a ${platform} chat connected`);
    valid('openre.chat.deleted@1', { ...where, platform, ids: ['1'], writer: null, all: false }, `a ${platform} line taken away`);
    valid('openre.chat-moderate-request@1', { act: 'ban', person: [{ platform, login: 'viewer1' }] }, `a ban on ${platform}`);
    valid('openre.chat-lines-request@1', { lines: [{ id: `${platform}:1`, stream_id: `std_${U}`, born_on: platform, text: 'hi', may_go_out: true }] }, `a line born on ${platform} goes out`);
}
for (const platform of ['Twitch', 'a', '-kick', 'two words', 'x'.repeat(41), 'you_tube']) {
    invalid('openre.chat.message@1', { ...line, platform }, `${JSON.stringify(platform)} is no platform id`);
    invalid('openre.chat-moderate-request@1', { act: 'ban', person: [{ platform, login: 'viewer1' }] }, `a ban names no ${JSON.stringify(platform)}`);
}
ok(new RegExp(contracts.schema('openre.chat-lines-request@1').properties.lines.items.properties.born_on.pattern).test('x'.repeat(40)), 'born_on takes a 40-letter platform id');
const place = { ...line, destination_id: `chp_${U}`, platform: 'telegram', room: '-1001234567890' };
valid('openre.chat.message@1', place, 'a line of a Telegram group: a chat place');
valid('openre.chat.status@1', { ...where, destination_id: `chp_${U}`, platform: 'telegram', room: '@somegroup', state: 'reconnecting', error: 'Telegram does not answer' }, 'a chat place reconnecting');
invalid('openre.chat.message@1', { ...line, destination_id: `str_${U}` }, 'a destination or a chat place, nothing else');
const address = `https://videos.example.org/w/${'a'.repeat(160)}`;
valid('openre.chat.message@1', { ...line, platform: 'peertube', room: address }, 'a PeerTube watch address, never cut');
valid('openre.chat.message@1', { ...line, platform: 'owncast', room: address }, 'an Owncast server address');
invalid('openre.chat.message@1', { ...line, platform: 'owncast', room: `${address}${'a'.repeat(200)}` }, 'an address is at most 200');
valid('openre.chat.message@1', { ...line, platform: 'zap-stream', room: `naddr1${'q'.repeat(194)}` }, 'a zap.stream address with its relays, 200');
invalid('openre.chat.message@1', { ...line, platform: 'kick', room: 'k'.repeat(201) }, 'a room is at most 200 on every platform');
valid('openre.chat.message@1', { ...line, platform: 'rumble', room: 'live-stream-api' }, 'Rumble\'s room never says its secret address');
valid('openre.chat.message@1', { ...line, writer: { ...line.writer, picture: `https://p.example/${'a'.repeat(482)}` } }, 'a writer\'s picture is at most 500');
invalid('openre.chat.message@1', { ...line, writer: { ...line.writer, picture: 'p'.repeat(501) } }, 'and no more');

// A poll says how many of its total voted without an account (anons), never which; older polls have no count.
for (const id of ['openre.poll.started', 'openre.poll.result']) {
    const poll = { poll_id: `pol_${U}`, stream_id: `std_${U}`, question: 'Q?', state: 'open', options: [{ n: 1, label: 'a', votes: 2 }, { n: 2, label: 'b', votes: 1 }], total: 3, by_platform: { openvibe: 2, telegram: 1 }, ends_at: '2027-01-01T20:05:00.000Z', ended_at: null };
    ok(!contracts.schema(`${id}@1`).required.includes('anons'), `${id}: anons is optional`);
    valid(`${id}@1`, { ...poll, anons: 2 }, `${id}: two anons voted`);
    invalid(`${id}@1`, { ...poll, anons: 1.5 }, `${id}: anons is a whole count`);
    invalid(`${id}@1`, { ...poll, anons: -1 }, `${id}: anons is never below 0`);
    invalid(`${id}@1`, { ...poll, anons: ['anon:1'] }, `${id}: never which anons`);
}
for (const id of [...CHAT_SHAPES, 'openre.poll.started', 'openre.poll.result', 'openre.chat-feed-event', 'openre.chat-lines-request', 'openre.chat-moderate-request', 'openre.chat-moderate-result']) {
    // openre.chat.message and its SSE line widened again with paid, gift and member_months (openre-paid-lines.test.js).
    eq(entry(id).version, ['openre.chat.message', 'openre.chat-feed-event'].includes(id) ? '1.2.0' : '1.1.0', `${id} only widens`);
}

// The SSE of openre.chat.read: the event's payload, a line without echo (the same fields, so the two never drift).
const { echo, ...fed } = line;
const message = contracts.schema('openre.chat.message@1');
const feedLine = contracts.schema('openre.chat-feed-event@1').anyOf[0];
eq(feedLine.properties, (({ echo: _e, ...rest }) => rest)(message.properties), 'an SSE line has the message payload\'s fields but echo');
eq(feedLine.required, message.required.filter((k) => k !== 'echo'), 'and requires the same but echo');
valid('openre.chat-feed-event@1', fed, 'a line as the SSE sends it');
invalid('openre.chat-feed-event@1', line, 'the SSE never sends echo');
valid('openre.chat-feed-event@1', { ...where, ids: ['k-1'], writer: null, all: false }, 'a deletion');

// What Chat passes to go out, and an app's own line.
const cleared = { id: 'kick:k-1', stream_id: `std_${U}`, born_on: 'kick', text: 'hi', may_go_out: true };
valid('openre.chat-lines-request@1', { lines: [cleared] }, 'one cleared line');
valid('openre.chat-lines-request@1', {}, 'nothing (both lists default to empty)');
invalid('openre.chat-lines-request@1', { lines: Array.from({ length: 101 }, () => cleared) }, 'at most 100 lines a request');
invalid('openre.chat-lines-request@1', { lines: [{ ...cleared, may_go_out: undefined }] }, 'a line says Chat\'s answer');
invalid('openre.chat-say-request@1', { text: 'hi', as: 'x'.repeat(26) }, 'a name is at most 25 characters');
invalid('openre.chat-say-request@1', { text: 'hi', to: ['someplace'] }, 'only the chats OpenRestream drives');
invalid('openre.chat-say-request@1', { text: 'hi', to: [] }, 'to names at least one platform');
invalid('openre.chat-say-result@1', { stream_id: `std_${U}`, platforms: [{ platform: 'kick', destination_id: `dst_${U}`, sent: false, why: '' }] }, 'a held line says why');

// Ban once.
const person = [{ platform: 'twitch', id: '12345' }];
valid('openre.chat-moderate-request@1', { act: 'ban', person }, 'a ban');
valid('openre.chat-moderate-request@1', { act: 'lift', person: [{ platform: 'kick', login: 'viewer1' }] }, 'a lift by login');
invalid('openre.chat-moderate-request@1', { act: 'timeout', minutes: 20161, person }, 'a time-out is at most 14 days');
invalid('openre.chat-moderate-request@1', { act: 'timeout', person }, 'a time-out names its minutes');
invalid('openre.chat-moderate-request@1', { act: 'ban', person: [{ platform: 'twitch', id: null, login: null }] }, 'an account is an id or a login');
invalid('openre.chat-moderate-request@1', { act: 'ban', person: [{ platform: 'twitch', login: 'a b' }] }, 'a login has no spaces');
invalid('openre.chat-moderate-request@1', { act: 'ban', person: Array.from({ length: 11 }, () => person[0]) }, 'at most 10 accounts');
invalid('openre.chat-moderate-request@1', { act: 'mute', person }, 'ban, timeout or lift');

// The capabilities: as proposed, with their schemas.
const read = cap('openre.chat.read');
eq([read.owner, read.status, read.visibility, read.permissions, read.resourceConstraints], ['openre', 'active', 'first-party', ['openre:read'], ['owner']], 'openre.chat.read as proposed');
eq(read.events, ['openre.chat.message', 'openre.chat.deleted', 'openre.chat.status'], 'openre.chat.read carries the three chat events');
eq(read.implementedBy, ['GET /api/v1/streams/:id/chat'], 'openre.chat.read is the SSE route');
const write = cap('openre.chat.write');
eq([write.owner, write.status, write.permissions, write.quotaClass], ['openre', 'active', ['openre:chat'], 'openre-write'], 'openre.chat.write as proposed');
eq(write.implementedBy, ['POST /api/v1/chat/lines', 'POST /api/v1/streams/:id/chat'], 'openre.chat.write: Chat\'s lines and an app\'s own line');
const mod = cap('openre.chat.moderate');
eq([mod.owner, mod.status, mod.permissions, mod.implementedBy], ['openre', 'active', ['openre:chat'], ['POST /api/v1/streams/:id/moderation']], 'openre.chat.moderate as proposed');
const feed = cap('live.openre.feed.write');
eq([feed.owner, feed.status, feed.visibility, feed.implementedBy], ['live', 'active', 'internal', ['PUT /internal/openre/feeds/:id']], 'live.openre.feed.write: Live\'s internal route for OpenRestream');
eq(feed.routeSchemas['PUT /internal/openre/feeds/:id'].successStatus, 202, 'the feed moves: 202');
for (const c of [read, write, mod, feed]) {
    for (const k of ['inputSchema', 'outputSchema']) ok(contracts.schema(c[k]), `${c.id}: ${k} ${c[k]} resolves`);
    for (const [route, s] of Object.entries(c.routeSchemas || {})) {
        ok(c.implementedBy.includes(route), `${c.id}: ${route} is one of its routes`);
        for (const k of ['inputSchema', 'outputSchema']) if (s[k]) ok(contracts.schema(s[k]), `${c.id} ${route}: ${s[k]} resolves`);
    }
}
ok(contracts.capabilities.get('live.openre.feed.write'), 'the loaded registry knows live.openre.feed.write');

// Own machines: openre.output.write says who holds it there (OpenRestream main).
ok(/own OpenVibe\.Link machine \(a node token naming its owner\)/.test(cap('openre.output.write').description), 'openre.output.write names the Link node token and its owner');

// The services.
const openre = contracts.services.get('openre');
for (const c of ['openre.chat.read', 'openre.chat.write', 'openre.chat.moderate']) ok(openre.capabilities.includes(c), `openre serves ${c}`);
for (const e of EVENTS) ok(openre.eventsProduced.includes(e), `openre produces ${e}`);
ok(contracts.services.get('live').capabilities.includes('live.openre.feed.write'), 'live serves live.openre.feed.write');

// The generated files.
const api = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/openapi/openre.json'), 'utf8'));
for (const p of ['/api/v1/chat/lines', '/api/v1/streams/{id}/chat', '/api/v1/streams/{id}/moderation']) ok(api.paths[p], `openre's OpenAPI has ${p}`);
ok(api.paths['/api/v1/chat/lines'].post.responses['202'], 'Chat\'s lines answer 202');
const liveApi = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/openapi/live.json'), 'utf8'));
ok(liveApi.paths['/internal/openre/feeds/{id}'] && liveApi.paths['/internal/openre/feeds/{id}'].put.responses['202'], 'live\'s OpenAPI has the feed route with 202');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
for (const t of ['OpenreChatMessagePayload', 'OpenrePollResultPayload', 'OpenreChatModerateRequest', 'LiveOpenreFeedMoveRequest']) ok(dts.includes(`export interface ${t} `), `the generated types carry ${t}`);

console.log(`openre-outside-platforms: ${checks} checks passed`);
