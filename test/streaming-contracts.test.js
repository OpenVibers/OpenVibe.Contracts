'use strict';
const assert = require('node:assert/strict');
const contracts = require('..');
const sample = (kind, name) => structuredClone(require('../fixtures/streaming.' + kind + '/valid/' + name + '.json'));
const offer = () => sample('offer', 'live');
const protectedOffer = () => sample('offer', 'protected-fallbacks');
const part = () => sample('part', 'webrtc-phone');
const cap = () => sample('capabilities', 'live');
let checks = 0;
function check(kind, value, expected, label) {
    const ref = 'streaming.' + kind + '@1';
    const result = contracts.validate(ref, value);
    assert.equal(result.valid, expected, label + ': ' + JSON.stringify(result.errors));
    if (!expected) assert.throws(() => contracts.assertValid(ref, value), { code: 'contract.invalid' });
    checks++;
}
function changed(kind, example, mutate, label) {
    const value = example(); mutate(value); check(kind, value, false, label);
}
check('offer', offer(), true, 'real HTTPS HLS seek, WebRTC, MSE FLV to fMP4, JSMPEG live-only');
check('offer', protectedOffer(), true, 'same/narrower alternatives including existing session/grant exchanges for protected MP4 and HLS');
changed('offer', protectedOffer, v => { v.offers[3].authorization = 'exact_link'; },
    'authorized exchange requires session or scoped service authorization');
changed('offer', protectedOffer, v => { v.offers[3].url += '?exp=1&sig=placeholder'; },
    'only the private authorized exchange returns its signed URL, not the reusable descriptor');
changed('offer', protectedOffer, v => { v.audience = 'public'; v.offers[3].audience = 'public'; v.offers[3].authorization = 'anonymous'; },
    'public descriptor cannot advertise an anonymous signed exchange');
for (const [i, changes, label] of [
    [0, { dvr: true, seek_ranges: [{ from_ms: 1, to_ms: 2 }] }, 'WebRTC cannot masquerade as seekable'],
    [1, { mime: 'video/webm; codecs="vp9"' }, 'FLV cannot use a WebM SourceBuffer'],
    [1, { mime: 'video/mp4' }, 'MSE must expose the actual decoder codec string'],
    [2, { codecs: ['h264', 'aac'] }, 'JSMPEG decoder must match encoded output'],
    [2, { url: 'https://live.example/jsmpeg' }, 'JSMPEG client requires WebSocket'],
    [3, { url: 'wss://live.example/hls' }, 'HLS playlist requires HTTPS'],
    [3, { dvr: false }, 'non-seekable offer cannot carry ranges'],
    [3, { seek_ranges: [] }, 'DVR requires nonempty range list'],
    [3, { seek_ranges: [{ from_ms: 5, to_ms: 4 }] }, 'reversed seek range'],
    [3, { seek_ranges: [{ from_ms: 3, to_ms: 4 }, { from_ms: 2, to_ms: 9 }] }, 'unordered seek ranges'],
    [3, { seek_ranges: [{ from_ms: 0, to_ms: 4 }, { from_ms: 3, to_ms: 9 }] }, 'overlapping seek ranges']
]) changed('offer', offer, v => Object.assign(v.offers[i], changes), label);
const touching = offer(); touching.offers[3].seek_ranges = [{ from_ms: 0, to_ms: 4 }, { from_ms: 4, to_ms: 9 }];
check('offer', touching, true, 'touching half-open ranges are valid and can denote separate source epochs');
changed('offer', offer, v => { delete v.timeline.origin_at; }, 'DVR needs a common verified UTC origin');
changed('offer', offer, v => { v.timeline.origin_at = '2026-12-18T01:31:00-08:00'; }, 'canonical wire UTC uses Z');
changed('offer', offer, v => { delete v.offers[0].path; }, 'no speculatively claimed unclassified route');
changed('offer', protectedOffer, v => { v.audience = 'private'; }, 'private source cannot fall back to unlisted');
changed('offer', protectedOffer, v => { v.offers[1].authorization = 'anonymous'; }, 'private rendition cannot be anonymous');
changed('offer', protectedOffer, v => { v.offers[1].authorization = 'exact_link'; }, 'private rendition cannot use link-only auth');
for (const url of ['https://', 'https:///', 'https://live..example/x', 'https://bad-.example/x', 'https://live.example/x\n', 'https://[ffxx::1]/x', 'https://live.example:99999/x',
    'https://live.example/x?anything=credential', 'https://user:pass@live.example/x', 'https://live.example/x#s', 'https://live.example/\\fake']) {
    changed('offer', offer, v => { v.offers[0].url = url; }, 'reject malformed or non-descriptor endpoint ' + url);
}
const mp4 = offer(); mp4.offers = [{ tech:'mp4', url:'https://live.example/recording.mp4', latency_class:'standard',
    container:'mp4', path:'passthrough', audience:'public', authorization:'anonymous' }];
delete mp4.timeline;
check('offer', mp4, true, 'MP4 without verified seek does not claim DVR or require UTC');
const mse = protectedOffer(); mse.offers[1].mime = 'video/mp4; codecs="avc1.42E01E,mp4a.40.2"';
check('offer', mse, true, 'MSE MPEG-TS can also remux to fMP4');
check('part', part(), true, 'WHIP audio and video have separately anchored clock rates; no container required');
check('part', sample('part','jsmpeg-ffmpeg'), true, 'split JSMPEG ports and their independently calibrated tracks');
const data = part(); data.tracks = [{ track_id:'untimed-metadata', type:'data', codec:'json' }]; delete data.timeline.origin_at;
check('part', data, true, 'untimed data needs no invented clock; part can exist before UTC is verified');
changed('part', () => data, v => { v.tracks[0].clock_rate = 1000; }, 'timed data must supply complete clock mapping');
changed('part', part, v => { v.tracks[1].track_id = v.tracks[0].track_id; }, 'track identity unique within a part');
changed('part', part, v => { delete v.timeline.broadcast_id; }, 'every part belongs to a canonical broadcast');
changed('part', part, v => { delete v.tracks[0].clock_rate; }, 'timed media clock rate required');
changed('part', part, v => { v.end_reason = 'restart'; }, 'end reason not present on an open part');
changed('part', part, v => { v.ended_at = '2026-12-18T09:30:59Z'; }, 'end precedes start');
const ingest = cap(); ingest.ingest.push({kind:'srt',url:'srt://ingest.example:9000/live'},{kind:'rtsp',url:'rtsps://ingest.example/live'},
    {kind:'hls-pull',url:'https://ingest.example/live.m3u8'},{kind:'future-adapter',url:'wss://ingest.example/media'});
check('capabilities', ingest, true, 'defined transport endpoints and open future adapters');
changed('capabilities', cap, v => { v.ingest[0].url = 'rtmp://live.example/whip'; }, 'WHIP refuses RTMP');
changed('capabilities', cap, v => { v.ingest[1].url = 'rtmp://live.example:0/ingest'; }, 'invalid port rejected');
// Verify that conditional schema constraints don't erase the published TypeScript field shapes.
const types = require('node:fs').readFileSync(require('node:path').join(__dirname, '../generated/typescript/index.d.ts'), 'utf8');
const streaming = types.slice(types.indexOf('/** streaming.part@'));
assert.match(streaming, /export interface StreamingPart[\s\S]*tracks: \{[\s\S]*track_id: string;[\s\S]*anchor_ticks\?: number;/);
assert.match(streaming, /export interface StreamingOffer[\s\S]*offers: \{[\s\S]*tech: string;[\s\S]*dvr\?: boolean;[\s\S]*seek_ranges\?: \{[\s\S]*from_ms: number;[\s\S]*to_ms: number;/);
assert.match(streaming, /export interface StreamingCapabilities[\s\S]*ingest: \{[\s\S]*kind: string;/);
assert.match(streaming, /delivery\?: "direct" \| "authorized_exchange";/);
assert.match(types, /export interface MediaBroadcastMetrics\b/);
assert.match(types, /export interface MediaTimeline\b/);
assert.match(types, /export type ChatTimelineResult\b/);
checks += 7;
console.log('Streaming contracts: ' + checks + ' checks passed');
