'use strict';

const assert = require('node:assert/strict');
const c = require('..');
const { load, buildOpenApi } = require('../lib/openapi');
const sample = (name) => require(`../fixtures/media.${name}/valid/example.json`);
const valid = (name, value) => c.validate(`media.${name}@1`, value).valid;
const snapshot = sample('timeline');
const request = sample('timeline-clip-request');

assert.ok(valid('timeline', snapshot));
assert.ok(valid('timeline', { ...snapshot, started_at: null, live_edge_at: null, ranges: [], gaps: [], markers: [], hls: null, thumbnails: null }));
assert.ok(!valid('timeline', { ...snapshot, revision: 0 }));
assert.ok(!valid('timeline', { ...snapshot, ranges: [{ ...snapshot.ranges[0], sources: ['ram', 'ram'] }] }));
assert.ok(!valid('timeline', { ...snapshot, ranges: [{ ...snapshot.ranges[0], sources: ['archive', 'r2-bucket-name'] }] }));
assert.ok(!valid('timeline', { ...snapshot, hls: { url: 'file:///internal/secret.m3u8' } }));
assert.ok(!valid('timeline', { ...snapshot, thumbnails: { ...snapshot.thumbnails, interval_seconds: 15 } }));
assert.ok(!valid('timeline', { ...snapshot, node_id: 'not-on-the-wire' }));

assert.ok(valid('timeline-clip-request', { ...request, from: '2026-12-17T09:12:00.125Z' }));
assert.ok(!valid('timeline-clip-request', { ...request, from: '2026-12-17T09:12:00.1250Z' }));
assert.ok(!valid('timeline-clip-request', { ...request, from: '2026-02-30T09:12:00Z' }));
assert.ok(!valid('timeline-clip-request', { ...request, from: '2026-12-17T09:12:00+00:00' }));
assert.ok(!valid('timeline-clip-request', { ...request, stream: '3222' }));
assert.ok(!valid('timeline-clip-request', { ...request, stream: Number.MAX_SAFE_INTEGER + 1 }));
assert.ok(!valid('timeline-clip-request', { ...request, visibility: 'public' }));

const result = sample('timeline-clip-result');
assert.ok(valid('timeline-clip-result', result));
assert.ok(valid('timeline-clip-result', { ...result, actual: { from: result.from, to: result.to } }));
assert.ok(!valid('timeline-clip-result', { ...result, clip: {} }));
const ready = { ...result, clip: { ...result.clip, status: 'ready' } };
assert.ok(!valid('timeline-clip-result', ready), 'ready requires verified actual bounds');
assert.ok(valid('timeline-clip-result', { ...ready, actual: { from: result.from, to: result.to } }));
for (const event of ['timeline.marker', 'timeline.range']) {
    const payload = sample(event);
    assert.ok(valid(event, payload));
    assert.ok(!valid(event, { ...payload, url: 'https://example.invalid/signed' }));
    assert.ok(!valid(event, { ...payload, storage_key: 'not-on-the-wire' }));
    assert.equal(c.resolve(`media.${event}@1`).visibility, 'internal');
    assert.ok(c.services.get('media').eventsProduced.includes(`media.${event}`));
}

const { docs } = buildOpenApi(load());
for (const cap of ['media.timeline.read', 'media.timeline.clip.create']) {
    assert.equal(c.capabilities.get(cap).status, 'planned');
    assert.equal(c.capabilities.check({ cap: ['media.object.*'], ns: ['*'] }, cap, { namespace: 'live' }).allowed, false);
    assert.equal(c.capabilities.check({ cap: [cap], ns: ['unrelated'] }, cap, { namespace: 'live' }).allowed, false);
}
for (const path of ['/v1/timelines/{streamId}', '/v1/clips', '/v1/clips/{clipId}']) {
    assert.equal(docs.media.paths[path], undefined, 'planned routes must not appear deployed in OpenAPI');
}
console.log('media timeline: planned shapes, UTC boundaries, tier vocabulary, internal events and capability isolation passed');
