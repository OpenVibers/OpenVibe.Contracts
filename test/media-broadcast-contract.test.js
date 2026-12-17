'use strict';

// A deterministic reference model for contract invariants, not an implementation or a runtime proof.
const assert = require('node:assert/strict');
const c = require('..');
const { load, buildOpenApi } = require('../lib/openapi');
const fixture = (id) => require(`../fixtures/${id}/valid/example.json`);
const valid = (id, v) => c.validate(`${id}@1`, v).valid;
const fixtureIds = c.catalog.map((r) => r.id).filter((id) =>
    id.startsWith('media.broadcast') || /^media\.timeline-(?:event|chapter)/.test(id));
assert.equal(fixtureIds.length, 19);
for (const id of fixtureIds) {
    assert.ok(valid(id, fixture(id)), `${id} example validates`);
    assert.ok(!valid(id, require(`../fixtures/${id}/invalid/refused.json`)), `${id} refused example does not validate`);
}
const verifiedCounts = fixture('media.broadcast-metrics');
assert.equal(verifiedCounts.current_viewers, 0, 'known zero is preserved');
assert.equal(verifiedCounts.unique_chatters, null, 'unknown count is not reported as zero');
assert.ok(valid('media.broadcast', { ...fixture('media.broadcast'), metrics: verifiedCounts }));
assert.ok(valid('media.broadcast-metrics', { ...verifiedCounts, openrestream_destinations: null }));
assert.ok(!valid('media.broadcast-metrics', { ...verifiedCounts, raw_viewer_ids: ['private'] }));
const clipBase = require('../fixtures/media.timeline/valid/example.json');
const cp = fixture('media.timeline-chapters');
assert.ok(valid('media.timeline', clipBase), 'old D14 object without chapters still reads');
assert.ok(valid('media.timeline', { ...clipBase, chapters: { status: 'pending' } }));
assert.ok(valid('media.timeline', { ...clipBase, chapters: cp }));
assert.ok(!valid('media.timeline', { ...clipBase, chapters: { status: 'pending', items: cp.items } }));
assert.ok(valid('media.timeline-chapters', { ...cp, items: [{ ...cp.items[0], playback: null }] }));
assert.ok(!valid('media.timeline-chapter-edit', { title: 'Caption', authorization: 'private' }));
assert.ok(!valid('media.timeline-chapter-edit', { from_ms: 1000 }));
assert.ok(valid('media.timeline-chapter-edit', { from_ms: 1000, to_ms: 8000, suppressed: true }));

const ev = fixture('media.timeline-event');
const gapEvent = { ...ev, at_ms: 600000, playback: { state: 'gap' }, kind: 'gap', payload: { to_ms: 660000, reason: 'network' } };
assert.ok(valid('media.timeline-event', gapEvent));
assert.ok(!valid('media.timeline-event', { ...gapEvent, playback: { state: 'playable', at_ms: 599999 } }));
assert.ok(!valid('media.timeline-event', { ...ev, payload: { ...ev.payload, ssid: 'office' } }));
assert.ok(!valid('media.timeline-event', { ...ev, payload: { ...ev.payload, private_window_title: 'private' } }));
const chatter = fixture('media.broadcast-chat-event');
assert.ok(!valid('media.broadcast-chat-event', { ...chatter, playback: { state: 'gap', at_ms: chatter.at_ms } }));
assert.ok(!valid('media.broadcast-chat-event', { ...chatter, kind: 'deleted' }));
const { text, ...noText } = chatter;
assert.ok(valid('media.broadcast-chat-event', { ...noText, kind: 'deleted' }));

const retained = [{ from: 0, to: 60, offset: 0 }, { from: 90, to: 150, offset: 60 }];
const playbackAt = (ms) => {
    const p = retained.find((x) => x.from <= ms && ms < x.to);
    return p ? { state: 'playable', at_ms: p.offset + (ms - p.from) } : { state: 'gap' };
};
const chapterMapping = (from, to) => {
    const p = retained.find((x) => x.from <= from && to <= x.to && from < to);
    return p ? { from_ms: p.offset + (from - p.from), to_ms: p.offset + (to - p.from) } : null;
};
assert.deepEqual(playbackAt(85), { state: 'gap' });
assert.deepEqual(playbackAt(90), { state: 'playable', at_ms: 60 });
assert.equal(chapterMapping(20, 120), null, 'cannot claim continuous playback across a gap');
assert.deepEqual(chapterMapping(95, 120), { from_ms: 65, to_ms: 90 });

const projectedChat = (records, { from, to, allowed }) => {
    if (!allowed) return [];
    const current = new Map();
    for (const ev of records) current.set(ev.source, ev);
    return [...current.values()].filter((e) => e.kind !== 'deleted' && from <= e.ms && e.ms < to)
        .map((e) => ({ source: e.source, utc: e.utc, playback: playbackAt(e.ms) }));
};
const chat = [
    { source: 'a', ms: 35, utc: '2026-12-17T09:00:00.035Z', kind: 'message' },
    { source: 'b', ms: 85, utc: '2026-12-17T09:00:00.085Z', kind: 'message' },
    { source: 'c', ms: 105, utc: '2026-12-17T09:00:00.105Z', kind: 'message' },
    { source: 'c', ms: 105, utc: '2026-12-17T09:00:00.105Z', kind: 'deleted' },
    { source: 'd', ms: 120, utc: '2026-12-17T09:00:00.120Z', kind: 'message' },
];
assert.deepEqual(projectedChat(chat, { from: 0, to: 90, allowed: true }), [
    { source: 'a', utc: chat[0].utc, playback: { state: 'playable', at_ms: 35 } },
    { source: 'b', utc: chat[1].utc, playback: { state: 'gap' } },
]);
assert.deepEqual(projectedChat(chat, { from: 90, to: 150, allowed: true }).map((x) => x.source), ['d']);
assert.deepEqual(projectedChat(chat, { from: 0, to: 150, allowed: false }), []);

function reference(owner, source) {
    let state = 'live', revision = 1, fence = 1, deadline = null, ends = 0, notices = 1;
    const replies = new Map(), seen = new Map();
    const append = (w, sequence) => {
        if (state !== 'live' || w !== fence || sequence <= (seen.get(w) ?? -1)) return false;
        seen.set(w, sequence); return true;
    };
    const interrupt = (now, w) => {
        if (state !== 'live' || w !== fence) return false;
        state = 'interrupted'; deadline = now + 1800000; ++revision; return true;
    };
    const end = ({ principal, rev, key }) => {
        if (principal !== owner) return 'denied';
        if (replies.has(key)) {
            const prior = replies.get(key);
            return prior.rev === rev ? prior.result : 'conflict';
        }
        if (state === 'ended' || rev !== revision) return 'conflict';
        ++ends; state = 'ended'; const result = ++revision; replies.set(key, { rev, result }); return result;
    };
    const resume = ({ principal, logicalSource, rev, now }) => {
        if (principal !== owner || source !== logicalSource) return 'denied';
        if (state !== 'interrupted' || rev !== revision || now >= deadline) return 'conflict';
        state = 'live'; ++revision; return ++fence;
    };
    const expire = (now, rev) => {
        if (state !== 'interrupted' || now < deadline || rev !== revision) return 'conflict';
        state = 'ended'; ++ends; return ++revision;
    };
    const read = () => ({ state, revision, fence, deadline, ends, notices });
    return { read, append, interrupt, end, resume, expire };
}
const m = reference('owner', 'camera-one');
assert.equal(m.append(1, 10), true);
assert.equal(m.append(1, 10), false, 'duplicate source fragment');
assert.equal(m.interrupt(100, 1), true, 'unexpected crash interrupts');
assert.equal(m.interrupt(125, 1), false, 'orphan heartbeat never extends grace');
const interrupted = m.read();
const opts = { principal: 'owner', logicalSource: 'camera-one', rev: interrupted.revision };
assert.equal(m.resume({ ...opts, now: interrupted.deadline }), 'conflict', 'exact grace boundary refuses');
assert.equal(m.resume({ ...opts, logicalSource: 'different-camera', now: 150 }), 'denied');
assert.equal(m.resume({ ...opts, now: interrupted.deadline - 1 }), 2, 'trusted exact source can rejoin before cutoff');
assert.equal(m.resume({ ...opts, now: 151 }), 'conflict', 'stale retry cannot start another epoch');
assert.equal(m.append(1, 11), false, 'old fragment fenced after rejoin');
assert.equal(m.append(2, 1), true);
assert.equal(m.read().notices, 1, 'resume is quiet');
assert.equal(m.interrupt(180, 2), true);
const args = { principal: 'owner', rev: m.read().revision, key: 'end-1' };
const ended = m.end(args);
assert.equal(m.end(args), ended, 'duplicate End is idempotent');
assert.equal(m.end({ ...args, rev: args.rev + 1 }), 'conflict', 'same key with a different request is not a retry');
assert.equal(m.end({ ...args, principal: 'other' }), 'denied', 'authorization applies even to replay');
assert.equal(m.read().ends, 1);
assert.equal(m.resume({ ...opts, rev: m.read().revision, now: 181 }), 'conflict', 'explicit End is final even during grace');
assert.equal(m.append(2, 2), false, 'late fragment cannot re-open an ended broadcast');
const expires = reference('owner', 'camera-one');
expires.interrupt(100, 1);
const e = expires.read();
assert.equal(expires.expire(e.deadline - 1, e.revision), 'conflict');
assert.equal(expires.expire(e.deadline, e.revision), e.revision + 1, 'expiry wins at the exact boundary');
assert.equal(expires.expire(e.deadline + 1, e.revision), 'conflict');
assert.equal(expires.resume({ ...opts, rev: expires.read().revision, now: e.deadline }), 'conflict');
assert.equal(expires.read().ends, 1);

const allowsHistoricalJoin = ({ target, source, owner, sourceOwner, existing, offered, known }) =>
    target !== source && owner === sourceOwner && known && offered.from < offered.to
    && existing.every((r) => offered.to <= r.from || r.to <= offered.from);
const historical = { target: 'object-a', source: 'object-b', owner: 'owner', sourceOwner: 'owner',
    existing: retained, offered: { from: 150, to: 175 }, known: true };
assert.ok(allowsHistoricalJoin(historical));
assert.ok(!allowsHistoricalJoin({ ...historical, offered: { from: 149, to: 175 } }), 'historical overlap rejects');
assert.ok(!allowsHistoricalJoin({ ...historical, known: false }), 'ambiguous provenance rejects');
assert.ok(!allowsHistoricalJoin({ ...historical, sourceOwner: 'other' }), 'cannot join another owner’s object');


const prior = [{ id: 'derived-a', from: 2, to: 25, title: 'Automatic' }];
const overrides = new Map([['derived-a', { id: 'derived-a', from: 35, to: 50, title: 'Creator anchor' }]]);
const overlay = (items, coverage) => {
    const s = new Map(items.map((p) => [p.id, p]));
    for (const v of overrides.values()) s.set(v.id, v);
    return [...s.values()].filter((x) => !x.suppressed && coverage.some((r) => r.from <= x.from && x.to <= r.to));
};
assert.equal(overlay(prior, retained)[0].title, 'Creator anchor');
assert.deepEqual(overlay([], retained), [overrides.get('derived-a')], 'creator anchor survives disappeared event');
assert.deepEqual(overlay([], [{ from: 90, to: 150 }]), [], 'outside coverage only hides the projection');
overrides.get('derived-a').suppressed = true;
assert.deepEqual(overlay(prior, retained), [], 'stale processing cannot revive a suppressed creator chapter');

const { docs } = buildOpenApi(load());
assert.equal(docs.media.paths['/v1/broadcasts/{objectId}'], undefined, 'planned endpoint is not advertised active');
console.log('broadcast/timeline contracts: 19 fixture pairs, lifecycle races, exact gap mapping, replay ACL/deletion, and durable chapter overrides passed (reference model)');
