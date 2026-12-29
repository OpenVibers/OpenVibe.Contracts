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

// The receipt is the twin of the report: a basic run's picture steps were skipped, never done or tried.
check(edit(speech, (v) => { v.receipt.steps[3].status = 'done'; }), false, 'a basic receipt whose describe step is done', '/receipt/steps/3/status');
check(edit(speech, (v) => { v.receipt.steps[1].status = 'failed'; }), false, 'a basic receipt whose keyframes step failed (it tried)', '/receipt/steps/1/status');

// picture: not_read at any depth: no keyframe says what was seen in it, and no frame was sent to a model.
const frame = { t: 1, url: 'https://media.openvibe.network/f/1.jpg', caption: '', text: '' };
check(edit(speech, (v) => { v.depth = 'standard'; v.keyframes = [frame]; }), true, 'a standard report whose every frame failed: the frame is there, unread');
check(edit(speech, (v) => { v.depth = 'standard'; v.keyframes = [{ ...frame, caption: 'a man in a red coat' }]; }), false, 'picture not read, yet a keyframe has a caption', '/keyframes/0/caption');
check(edit(speech, (v) => { v.depth = 'standard'; v.keyframes = [{ ...frame, text: 'SALE' }]; }), false, 'picture not read, yet a keyframe has text on screen', '/keyframes/0/text');
check(edit(speech, (v) => { v.depth = 'standard'; v.receipt.models.push({ step: 'describe', provider: 'openai', model: 'gpt-4o-mini', tokens_in: 900, tokens_out: 80, cost_usd: 0.001 }); }), false, 'picture not read, yet a frame call was made', '/receipt/models/1/step');

// The scope agrees with what the report carries: a failure is not_heard or not_measured, never no_sound.
const mute = (v) => { v.probe.audio = null; v.scope.speech = 'no_sound'; v.scope.sound = 'no_sound'; delete v.sound; v.transcript = { lang: 'und', words: [], text: '' }; v.entities = []; };
check(edit(speech, mute), true, 'a basic report of a file without an audio stream');
check(edit(legacy, (v) => { v.probe.audio = null; }), true, 'a report from before 1.1.0 without audio and without a scope');
check(edit(speech, (v) => { mute(v); v.probe.audio = { codec: 'aac', sample_rate: 48000, channels: 1 }; }), false, 'no_sound while the probe found an audio stream (a failure read as none)', '/probe/audio');
check(edit(speech, (v) => { v.probe.audio = null; }), false, 'speech heard and sound measured while the probe found no audio', '/scope/speech');
check(edit(speech, (v) => { v.scope.speech = 'not_heard'; }), false, 'speech not heard, yet a transcript', '/transcript/words');
check(edit(speech, (v) => { v.scope.sound = 'not_measured'; }), false, 'sound not measured, yet a measurement', '');
check(edit(speech, (v) => { mute(v); v.sound = { mean_db: -20, max_db: -2, events: [{ start: 0, end: 62, kind: 'sound' }] }; }), false, 'no sound, yet a measurement of sound', '');

// The event: basic is a depth a page can follow, and nothing else is.
check(reading, true, 'a standard event from before 1.1.0', null, 'ai.video_analysis.updated@1');
check(listening, true, 'a basic run listening', null, 'ai.video_analysis.updated@1');
check(edit(listening, (v) => { v.depth = 'audio'; }), false, 'an unknown depth on the event', '/depth', 'ai.video_analysis.updated@1');
check(edit(listening, (v) => { v.step = 'describe'; v.steps[3].status = 'running'; }), false, 'a basic run at the describe step', '/step', 'ai.video_analysis.updated@1');
check(edit(listening, (v) => { v.steps[3].status = 'pending'; }), false, 'a basic run whose describe step is still to come', '/steps/3/status', 'ai.video_analysis.updated@1');
check(edit(listening, (v) => { v.steps[1].status = 'done'; }), false, 'a basic run whose keyframes were taken', '/steps/1/status', 'ai.video_analysis.updated@1');
check(edit(reading, (v) => { v.step = 'describe'; }), true, 'a standard run at the describe step', null, 'ai.video_analysis.updated@1');

console.log(`ai-video-analysis-basic: ${n} checks passed`);
