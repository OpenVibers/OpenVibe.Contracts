'use strict';

// The sound contracts (plan audio 1222 §3–§4): every example in §4 of the plan, filled in with real ids,
// is a valid fixture, and the refusals of §3.1 hold through contracts.validate.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const c = require('..');

const FIX = path.join(__dirname, '..', 'fixtures');
const read = (id, kind, name) => JSON.parse(fs.readFileSync(path.join(FIX, id, kind, name + '.json'), 'utf8'));
const ok = (id, v) => { const r = c.validate(`${id}@1`, v); assert.ok(r.valid, `${id}: ${JSON.stringify(r.errors)}`); };
const refused = (id, v, pathRe, msgRe) => {
    const r = c.validate(`${id}@1`, v);
    assert.equal(r.valid, false, `${id} must refuse ${JSON.stringify(v).slice(0, 120)}`);
    if (pathRe) assert.ok(r.errors.some(e => pathRe.test(e.path) && (!msgRe || msgRe.test(e.message))), `${id}: ${JSON.stringify(r.errors)}`);
};

const IDS = ['media.sound-recipe', 'media.sound', 'media.sound-peaks', 'media.sound-analysis', 'media.sound-quote-result',
    'media.frames-batch-result', 'media.sound.rendered', 'media.sound.analyzed', 'media.sound.withdrawn'];
for (const id of IDS) {
    const e = c.resolve(`${id}@1`);
    assert.equal(e.owner, 'media');
    assert.equal(e.status, 'planned', `${id} is planned until Media validates with it`);
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(FIX, id, kind);
        const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
        assert.ok(files.length > 0, `${id} has ${kind} fixtures`);
        for (const f of files) assert.equal(c.validate(`${id}@1`, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).valid, kind === 'valid', `${id} ${kind}/${f}`);
    }
}
for (const t of ['media.sound.rendered', 'media.sound.analyzed', 'media.sound.withdrawn']) {
    assert.ok(c.services.get('media').eventsProduced.includes(t), `media produces ${t}`);
}
assert.match(c.ids.newId('sound'), /^snd_[0-9A-HJKMNP-TV-Z]{26}$/);

// §4.2: the stitched sound adds up as the plan says: 7600 + 4400 − 250 + 400 + 6200 = 18350.
const tuesday = read('media.sound-recipe', 'valid', 'plan-4-2-tuesday');
const stitched = read('media.sound', 'valid', 'plan-4-2-stitched');
const total = tuesday.parts.reduce((sum, p) => sum + (p.to_ms - p.from_ms) - ((p.join && p.join.crossfade_ms) || 0) + ((p.join && p.join.gap_ms) || 0), 0);
assert.equal(total, stitched.duration_ms);
assert.deepEqual(stitched.moments, tuesday.parts.map(p => `${p.src}:${p.from_ms}-${p.to_ms}`));
ok('media.sound', read('media.sound', 'valid', 'plan-4-2-live'));                    // the live cut's { sound }
ok('media.sound', read('media.sound-quote-result', 'valid', 'plan-4-3-quote').sound); // the quote's { sound }

// §3.1 refusals, with no override.
const part = tuesday.parts[0];
const withPart = (p) => ({ ...tuesday, parts: [p, ...tuesday.parts.slice(1)] });
refused('media.sound-recipe', withPart({ ...part, to_ms: part.from_ms + 249 }), /^\/parts\/0$/, /at least 250 ms/);
ok('media.sound-recipe', { v: 1, parts: [{ ...part, to_ms: part.from_ms + 250 }] });
refused('media.sound-recipe', withPart({ ...part, to_ms: part.from_ms + 30 * 60000 + 1 }), /^\/parts\/0$/, /at most/);
refused('media.sound-recipe', withPart({ ...part, to_ms: part.from_ms }), /^\/parts\/0\/to_ms$/);
refused('media.sound-recipe', withPart({ ...part, speed: 3 }), /speed/);
for (const field of ['pitch', 'formant', 'reverse', 'voice', 'tts']) refused('media.sound-recipe', withPart({ ...part, [field]: 1 }));
refused('media.sound-recipe', { v: 1, parts: Array.from({ length: 65 }, (_, i) => ({ ...part, from_ms: i * 1000, to_ms: i * 1000 + 500 })) }, /^\/parts$/);
ok('media.sound-recipe', { v: 1, parts: Array.from({ length: 64 }, (_, i) => ({ ...part, from_ms: i * 1000, to_ms: i * 1000 + 500 })) });
const srcs = (n) => Array.from({ length: n }, (_, i) => ({ src: `med_01JFA6X2Q8M4T7VBN3K9R5W${String(i).padStart(3, '0')}`, from_ms: 0, to_ms: 1000 }));
ok('media.sound-recipe', { v: 1, parts: srcs(16) });
refused('media.sound-recipe', { v: 1, parts: srcs(17) }, /^\/parts$/, /16 distinct sources/);
refused('media.sound-recipe', { v: 1, parts: srcs(16), bed: { src: 'med_01JFC8W3N6R2T5Y9KQ4M7XBVDH' } }, /^\/parts$/, /16 distinct/);
refused('media.sound-recipe', withPart({ ...part, join: { gap_ms: 400 } }), /^\/parts\/0\/join$/);
refused('media.sound-recipe', { ...tuesday, parts: [tuesday.parts[0], { ...tuesday.parts[1], join: { crossfade_ms: 4400 } }] }, /crossfade_ms$/, /shorter/);
refused('media.sound-recipe', { ...tuesday, parts: [tuesday.parts[0], { ...tuesday.parts[1], join: { crossfade_ms: 250, gap_ms: 400 } }] });
refused('media.sound-recipe', { ...tuesday, parts: [tuesday.parts[0], { ...tuesday.parts[1], mute: [{ from_ms: 4000, to_ms: 4500, with: 'bleep' }] }] }, /mute\/0\/to_ms$/, /inside its part/);
refused('media.sound-recipe', { ...tuesday, parts: [tuesday.parts[0], { ...tuesday.parts[1], mute: [{ from_ms: 500, to_ms: 500, with: 'bleep' }] }] }, /mute\/0\/to_ms$/);
refused('media.sound-recipe', { ...tuesday, out: { loudness_lufs: -20 } });
refused('media.sound-recipe', { ...tuesday, out: { format: 'mp3' } }, /\/out/);         // the format is picked at render time
refused('media.sound-recipe', { ...tuesday, title: 'x'.repeat(33 * 1024) });
const big = c.validate('media.sound-recipe@1', { v: 1, parts: [{ ...part, mute: Array.from({ length: 64 }, (_, i) => ({ from_ms: i * 100, to_ms: i * 100 + 50, with: 'silence' })) }] });
assert.ok(big.valid, 'a 64-bleep part fits the 32 KB body');

// The sound, the peaks and the quote hold their ranges.
refused('media.sound', { ...stitched, cuts: [...stitched.cuts].reverse() }, /^\/cuts\/1\/at_ms$/, /time order/);
refused('media.sound', { ...stitched, status: 'deleted' });                               // a deleted sound is a 404, never a body
refused('media.sound', { ...stitched, recipe: withPart({ ...part, to_ms: part.from_ms + 100 }) }, /^\/recipe\/parts\/0$/);
const peaks = read('media.sound-peaks', 'valid', 'plan-4-2-level-1');
assert.equal(peaks.data.length, 50);
refused('media.sound-peaks', { ...peaks, samples_per_pixel: 160 }, /samples_per_pixel/);
refused('media.sound-peaks', { ...peaks, to_ms: 20000 }, /^\/to_ms$/, /duration_ms/);
refused('media.sound-peaks', { ...peaks, from_ms: 2000 }, /^\/to_ms$/);
refused('media.sound-peaks', { ...peaks, data: [...peaks.data.slice(0, 49), 128] }, /^\/data/);
const quote = read('media.sound-quote-result', 'valid', 'plan-4-3-quote');
ok('media.sound-quote-result', { ...quote, speaker: null, sound: undefined, snapped: { start: 'word', end: 'word+quiet' } });
refused('media.sound-quote-result', { ...quote, to_ms: 3722140 }, /^\/to_ms$/);
refused('media.sound-quote-result', { ...quote, words: [] });
// The moment names the range exactly: a zero-padded one is another string for every consumer that keys on it.
const quoteSrc = quote.moment.split(':')[0];
refused('media.sound-quote-result', { ...quote, moment: `${quoteSrc}:0${quote.from_ms}-0${quote.to_ms}` }, /^\/moment$/);
// A quote's rendered sound (render:true) holds the sound's own rules, as it does answered alone.
const shortRecipe = withPart({ ...part, to_ms: part.from_ms + 100 });
ok('media.sound-quote-result', { ...quote, sound: stitched });
refused('media.sound-quote-result', { ...quote, sound: { ...stitched, recipe: shortRecipe } }, /^\/sound\/recipe\/parts\/0$/, /at least 250 ms/);
refused('media.sound-quote-result', { ...quote, sound: { ...stitched, moments: [`${stitched.moments[0].split(':')[0]}:500-500`] } }, /^\/sound\/moments\/0$/);
refused('media.sound-quote-result', { ...quote, sound: { ...stitched, cuts: [...stitched.cuts].reverse() } }, /^\/sound\/cuts\/1\/at_ms$/);
// Speakers stay anonymous everywhere a speaker appears.
const analysis = read('media.sound-analysis', 'valid', 'every-kind');
const turn = analysis.analyses.speakers.turns[0];
refused('media.sound-analysis', { ...analysis, analyses: { speakers: { ...analysis.analyses.speakers, turns: [{ ...turn, voiceprint: 'x' }] } } });
refused('media.sound-analysis', { ...analysis, analyses: {} });
const batch = read('media.frames-batch-result', 'valid', 'plan-4-2-crop');
refused('media.frames-batch-result', { ...batch, budget_ms_used: 15001 });

console.log('media-sound-contracts: the sound recipe, sound, peaks, analysis, quote, frames batch and three events hold');
