'use strict';

const assert = require('node:assert/strict');
const c = require('..');
const { load, buildOpenApi } = require('../lib/openapi');
const sample = (name) => require(`../fixtures/media.${name}/valid/example.json`);
const valid = (name, value) => c.validate(`media.${name}@1`, value).valid;
const frame = sample('frame');
const metadata = sample('frames-preview');
const timeline = require('../fixtures/media.timeline/valid/with-frames.json');
const prefix = `/v1/frames/${timeline.object_id}/`;

assert.ok(valid('timeline', timeline), 'D14 accepts integrated D15 optional preview');
assert.ok(valid('timeline', { ...timeline, frames: { status: 'pending' } }));
assert.ok(valid('timeline', { ...timeline, frames: { status: 'unavailable' } }));
assert.ok(!valid('timeline', { ...timeline, frames: { status: 'pending', sheets: metadata.sheets } }));
assert.ok(!valid('frames-preview', { ...metadata, sheets: [], recent: [] }));
assert.ok(valid('frames-preview', { ...metadata, max_distance_ms: 15000 }), 'server can cover the interior of adjacent 30s static frames');
assert.ok(!valid('frames-preview', { ...metadata, max_distance_ms: 30001 }));
assert.ok(!valid('frames-preview', { ...metadata, every_s: 5 }));
assert.ok(!valid('frames-preview', { ...metadata, frame_url_template: 'https://example.invalid/image?at_ms={at_ms}' }));
assert.ok(!valid('frames-preview', { status: 'pending', frame_url_template: metadata.frame_url_template }));
assert.ok(metadata.frame_url_template.startsWith(prefix));
for (const sheet of metadata.sheets) {
    assert.ok(sheet.url.startsWith(prefix));
    assert.ok(sheet.from_ms < sheet.to_ms);
    assert.ok(timeline.ranges.some((r) => r.from_ms <= sheet.from_ms && sheet.to_ms <= r.to_ms));
    assert.equal(new Set(sheet.tiles.map((t) => t.index)).size, sheet.tiles.length);
    assert.ok(sheet.tiles.every((t, i, a) => t.index < sheet.cols * sheet.rows
        && sheet.from_ms <= t.at_ms && t.at_ms < sheet.to_ms && (!i || a[i - 1].at_ms < t.at_ms)));
}
for (const r of metadata.recent) {
    assert.ok(r.url.startsWith(prefix));
    assert.ok(timeline.ranges.some((window) => window.from_ms <= r.at_ms && r.at_ms < window.to_ms));
}

assert.ok(valid('frame', frame));
const { at, ...elapsedFrame } = frame;
assert.ok(valid('frame', elapsedFrame), 'an untimed upload does not need wall UTC');
assert.ok(valid('frame', { ...elapsedFrame, score: null, reasons: ['rebuilt'], source: 'vod_rebuilt' }));
assert.ok(!valid('frame', { ...frame, at_ms: 0.1 }));
assert.ok(!valid('frame', { ...frame, at: '2026-12-17T09:00:00+00:00' }));
assert.ok(!valid('frame', { ...frame, score: 1.01 }));
assert.ok(!valid('frame', { ...frame, reasons: ['scene', 'scene'] }));
assert.ok(!valid('frame', { ...frame, url: prefix + 'assets/frame.webp?token=abc' }));
assert.ok(!valid('frame', { ...frame, url: prefix + 'assets/../frame.webp' }));
assert.ok(!valid('frames-at-query', { t: '2026-12-17T09:00:00Z' }));
assert.ok(!valid('frames-at-query', { at_ms: Number.MAX_SAFE_INTEGER + 1 }));
assert.ok(valid('frames-at-result', sample('frames-at-result')));
assert.ok(!valid('frames-at-result', { ...sample('frames-at-result'), object_id: 3222 }));
assert.ok(!valid('frames-strip-query', { ...sample('frames-strip-query'), limit: 61 }));
assert.ok(valid('frames-strip-result', { ...sample('frames-strip-result'), frames: { status: 'pending' } }));
assert.ok(!valid('frames-search-request', { ...sample('frames-search-request'), query: 'a'.repeat(401) }));
assert.ok(!valid('frames-search-request', { ...sample('frames-search-request'), remote_provider: 'external' }));
assert.ok(valid('frames-search-result', { ...sample('frames-search-result'), matches: [], coverage: 'none' }));
assert.equal(c.resolve('media.frame.scene@1').visibility, 'internal');
assert.ok(c.services.get('media').eventsProduced.includes('media.frame.scene'));
for (const extra of ['embedding', 'subject', 'url', 'hash', 'query', 'text']) {
    assert.ok(!valid('frame.scene', { ...sample('frame.scene'), [extra]: 'hidden' }));
}
for (const verb of ['at', 'strip', 'search']) {
    const key = 'media.frames.' + verb;
    assert.equal(c.capabilities.get(key).status, 'planned');
    assert.equal(c.capabilities.check({ cap: ['media.object.*'], ns: ['*'] }, key, { namespace: 'live' }).allowed, false);
    assert.equal(c.capabilities.check({ cap: [key], ns: ['other'] }, key, { namespace: 'live' }).allowed, false);
}
assert.equal(buildOpenApi(load()).docs.media.paths['/v1/frames/{objectId}'], undefined);
console.log('media frames: object IDs, elapsed clocks, bounded adaptive sheets, pending privacy, internal events and planned grants passed');
