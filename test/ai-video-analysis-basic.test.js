'use strict';
// ai.video-analysis@1 1.1.0 and ai.video_analysis.updated@1 1.1.0: a video analysis may run at the basic
// depth, which reads the sound only (the transcript and the level and silent spans ffmpeg measured).
// Its report names its scope, so it cannot pass for one that looked at the picture: a basic report with
// a keyframe, a frame call or a thing "seen" in a frame is refused. Reports from before 1.1.0 stay valid.
const assert = require('node:assert/strict');
const { validate, catalog } = require('..');
const legacy = require('../fixtures/ai.video-analysis/valid/screen-recording.json');
const speech = require('../fixtures/ai.video-analysis/valid/basic-speech-only.json');
const silent = require('../fixtures/ai.video-analysis/valid/basic-silent.json');
const reading = require('../fixtures/ai.video_analysis.updated/valid/reading.json');
const listening = require('../fixtures/ai.video_analysis.updated/valid/basic-listening.json');
const ref = 'ai.video-analysis@1';
let n = 0;

function check(value, valid, label, at, id = ref) {
    const result = validate(id, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (at) assert.ok(result.errors.some((e) => String(e.path).startsWith(at)), `${label}: expected an error at ${at}, got ${JSON.stringify(result.errors)}`);
    n++;
}
function edit(base, change) {
    const v = structuredClone(base);
    change(v);
    return v;
}

assert.equal(catalog.find((c) => c.id === 'ai.video-analysis').version, '1.1.0');
assert.equal(catalog.find((c) => c.id === 'ai.video_analysis.updated').version, '1.1.0');

// Before 1.1.0, and the new depths beside it.
check(legacy, true, 'a report from before 1.1.0');
check(speech, true, 'a basic report of a speech-only video');
check(silent, true, 'a basic report of a silent video');
check(edit(legacy, (v) => { v.depth = 'standard'; v.scope = { picture: 'read', speech: 'heard', sound: 'not_measured' }; }), true, 'a standard report naming its scope');
check(edit(legacy, (v) => { v.depth = 'standard'; }), true, 'a standard report with a depth and no scope');
check(edit(legacy, (v) => { v.depth = 'basic'; }), false, 'a basic report without its scope', '');
check(edit(legacy, (v) => { v.depth = 'audio'; }), false, 'an unknown depth', '/depth');

// Basic never looks at the picture, and the report cannot say it did.
check(require('../fixtures/ai.video-analysis/invalid/basic-with-keyframe.json'), false, 'a basic report with a keyframe', '/keyframes');
check(require('../fixtures/ai.video-analysis/invalid/basic-entity-from-frame.json'), false, 'a basic report naming a thing seen in a frame', '/entities/0/evidence/0/from');
check(edit(speech, (v) => { v.scope.picture = 'read'; }), false, 'a basic report that says the picture was read', '/scope/picture');
check(edit(speech, (v) => { v.receipt.models.push({ step: 'describe', provider: 'openai', model: 'gpt-4o-mini', tokens_in: 900, tokens_out: 80, cost_usd: 0.001 }); }), false, 'a basic report with a frame call', '/receipt/models/1/step');
check(edit(speech, (v) => { v.depth = 'standard'; }), true, 'the same report at standard, with the picture not read (every frame failed)');
check(edit(legacy, (v) => { v.scope = { picture: 'not_read', speech: 'heard', sound: 'not_measured' }; }), false, 'any report whose picture was not read naming a thing seen in a frame', '/entities/0/evidence/0/from');

// The sound: measured means it is there, and it is a measurement in dBFS.
check(edit(speech, (v) => { delete v.sound; }), false, 'a scope that says measured without the measurement', '');
check(edit(speech, (v) => { delete v.sound; v.scope.sound = 'not_measured'; }), true, 'a basic report whose sound could not be measured');
check(edit(speech, (v) => { v.sound.mean_db = 4; }), false, 'a level above 0 dBFS', '/sound/mean_db');
check(edit(speech, (v) => { v.sound.mean_db = null; v.sound.max_db = null; }), true, 'levels that were not measured are null');
check(edit(speech, (v) => { v.sound.events[0].kind = 'music'; }), false, 'a sound event that is a guess, not a measurement', '/sound/events/0/kind');
check(edit(speech, (v) => { v.sound.events[0].start = -1; }), false, 'a span before the start', '/sound/events/0/start');
check(edit(speech, (v) => { v.sound.events[0].label = 'birds'; }), false, 'an unknown field on a sound event', '/sound/events/0');
check(edit(speech, (v) => { v.scope.speech = 'maybe'; }), false, 'an unknown speech scope', '/scope/speech');
check(edit(speech, (v) => { v.scope.extra = true; }), false, 'an unknown scope field', '/scope');

// The event: basic is a depth a page can follow, and nothing else is.
check(reading, true, 'a standard event from before 1.1.0', null, 'ai.video_analysis.updated@1');
check(listening, true, 'a basic run listening', null, 'ai.video_analysis.updated@1');
check(edit(listening, (v) => { v.depth = 'audio'; }), false, 'an unknown depth on the event', '/depth', 'ai.video_analysis.updated@1');

console.log(`ai-video-analysis-basic: ${n} checks passed`);
