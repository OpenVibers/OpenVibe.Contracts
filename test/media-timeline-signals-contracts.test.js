'use strict';
/**
 * The timeline Signals answer (plan new 324): what GET /v1/timelines/:objectId/signals takes and answers, so Media
 * serves one shape and the Node and browser SDK clients validate the same one.
 *   node test/media-timeline-signals-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const fixture = (id, kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', id, kind, name), 'utf8'));
const A = (value) => contracts.validate('media.timeline-signals@1', value).valid;
const Q = (value) => contracts.validate('media.timeline-signals-query@1', value).valid;

const OBJECT = 'med_01K9WC28KB3AXPVD0C9W3E7Y6F';
const answer = (tracks, extra = {}) => ({ object_id: OBJECT, revision: 3, from_ms: 0, to_ms: 60000, bucket_ms: 60000, tracks, ...extra });
const bucket = (value) => ({ from_ms: 0, to_ms: 60000, value });
const track = (kind, values) => ({ kind, available: true, values });

// both ids are in the catalog, planned, owned by Media
for (const id of ['media.timeline-signals', 'media.timeline-signals-query']) {
    const entry = contracts.catalog.find((c) => c.id === id);
    assert.ok(entry, `${id} is in the catalog`);
    assert.equal(entry.owner, 'media', `${id} is Media's`);
    assert.equal(entry.status, 'planned', `${id} is planned until Media serves it`);
}

// the fixtures the repo checks
assert.equal(A(fixture('media.timeline-signals', 'valid', 'example.json')), true, 'a whole answer validates');
for (const name of ['refused.json', 'invented-zeroes.json', 'sound-label.json', 'tracks-as-object.json']) {
    assert.equal(A(fixture('media.timeline-signals', 'invalid', name)), false, `${name} is refused`);
}
assert.equal(Q(fixture('media.timeline-signals-query', 'valid', 'example.json')), true, 'a whole query validates');
assert.equal(Q(fixture('media.timeline-signals-query', 'invalid', 'refused.json')), false, 'a bad query is refused');

// the answer's frame
assert.equal(A(answer([])), true, 'an answer with no tracks');
assert.equal(A(answer([], { object_id: '42' })), false, 'the object is a canonical Media id');
assert.equal(A(answer([], { revision: 0 })), false, 'a revision is 1 or more');
assert.equal(A(answer([], { bucket_ms: 999 })), false, 'a bucket is at least a second');
assert.equal(A(answer([], { bucket_ms: 2592000001 })), false, 'a bucket is at most 30 days');
assert.equal(A(answer([], { from_ms: -1 })), false, 'elapsed time is never negative');
assert.equal(A(answer([], { from_ms: 1.5 })), false, 'elapsed time is whole milliseconds');
assert.equal(A(answer([], { extra: true })), false, 'an answer carries nothing else');
for (const key of ['object_id', 'revision', 'from_ms', 'to_ms', 'bucket_ms', 'tracks']) {
    const body = answer([]);
    delete body[key];
    assert.equal(A(body), false, `an answer carries ${key}`);
}

// a track is an array item, one per kind
assert.equal(A(answer({ markers: { available: true, values: [] } })), false, 'tracks are an array, never an object by kind');
assert.equal(A(answer([track('markers', []), track('markers', [])])), false, 'a kind comes at most once');
assert.equal(A(answer([track('speech', []), track('sound', []), track('markers', [])])), true, 'all three kinds');
assert.equal(A(answer([track('faces', [])])), false, 'speech, sound and markers only');

// speech is a covered fraction, sound and markers are counts
assert.equal(A(answer([track('speech', [bucket(0.25)])])), true, 'speech covers a quarter of the bucket');
assert.equal(A(answer([track('speech', [bucket(1.5)])])), false, 'speech covers at most the whole bucket');
assert.equal(A(answer([track('speech', [bucket(-0.1)])])), false, 'speech is never negative');
assert.equal(A(answer([track('sound', [bucket(3)])])), true, 'three sounds start in the bucket');
assert.equal(A(answer([track('sound', [bucket(0.5)])])), false, 'a sound count is whole');
assert.equal(A(answer([track('markers', [bucket(2)])])), true, 'two markers in the bucket');
assert.equal(A(answer([track('markers', [bucket(-1)])])), false, 'a marker count is never negative');
assert.equal(A(answer([track('markers', [{ ...bucket(1), text: 'goal' }])])), false, 'a bucket carries no marker text');
assert.equal(A(answer([track('sound', [{ ...bucket(1), label: 'applause' }])])), false, 'a bucket carries no sound label');
assert.equal(A(answer([track('speech', [{ ...bucket(1), words: 'hello' }])])), false, 'a bucket carries no words');
assert.equal(A(answer([track('speech', [{ from_ms: 0, value: 1 }])])), false, 'a bucket names its window');
assert.equal(A(answer([track('markers', Array.from({ length: 601 }, () => bucket(0)))])), false, 'at most 600 buckets');

// an unavailable track says why and invents nothing
const off = (kind, reason, values = []) => ({ kind, available: false, reason, values });
assert.equal(A(answer([off('speech', 'transcript_disabled')])), true, 'speech off because transcripts are off');
assert.equal(A(answer([off('sound', 'transcript_missing')])), true, 'sound off because there is no transcript');
assert.equal(A(answer([off('speech', 'transcript_unavailable')])), true, 'speech off because the transcript could not be read');
assert.equal(A(answer([off('speech', 'transcript_disabled', [bucket(0)])])), false, 'an unavailable track invents no zeroes');
assert.equal(A(answer([{ kind: 'speech', available: false, values: [] }])), false, 'an unavailable track says why');
assert.equal(A(answer([off('speech', 'because')])), false, 'the reason is one Media names');
assert.equal(A(answer([{ ...track('speech', []), reason: 'transcript_missing' }])), false, 'an available track has no reason');
assert.equal(A(answer([off('markers', 'transcript_missing')])), false, 'markers come from the snapshot, never unavailable');

// the query
assert.equal(Q({}), true, 'every part of the query is optional');
for (const kinds of ['speech', 'sound', 'markers', 'speech,sound', 'markers,speech', 'sound,markers,speech']) {
    assert.equal(Q({ kinds }), true, `kinds ${kinds}`);
}
for (const kinds of ['', 'faces', 'speech,', ',speech', 'speech,speech', 'speech,sound,speech', 'speech sound', 'speech,sound,markers,speech']) {
    assert.equal(Q({ kinds }), false, `kinds ${JSON.stringify(kinds)} is refused`);
}
assert.equal(Q({ from_ms: 0, to_ms: 1 }), true, 'a one millisecond window');
assert.equal(Q({ from_ms: -1 }), false, 'from_ms is never negative');
assert.equal(Q({ to_ms: 0 }), false, 'to_ms ends after the start of the timeline');
assert.equal(Q({ bucket_ms: 1000 }), true, 'a one second bucket');
assert.equal(Q({ bucket_ms: 999 }), false, 'a bucket is at least a second');
assert.equal(Q({ from: 0, to: 1000 }), false, 'the canonical names are from_ms and to_ms');
assert.equal(Q({ signal: true }), false, 'nothing else is part of the query');

console.log('media timeline signals contracts: ok');
