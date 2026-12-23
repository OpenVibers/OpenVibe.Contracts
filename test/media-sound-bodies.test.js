'use strict';

// The §4.2 create and live-cut bodies (plan audio 1222): media.sound-create-request@1 carries a title, a
// visibility and a recipe that keeps every recipe rule; media.sound-live-result@1 names the new sound, the
// stretch it was cut from and how far behind live that stretch ends.
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const c = require('..');

const FIX = path.join(__dirname, '..', 'fixtures');
const read = (id, kind, name) => JSON.parse(fs.readFileSync(path.join(FIX, id, kind, name + '.json'), 'utf8'));
const check = (id, v) => c.validate(`${id}@1`, v);
const refused = (id, v, pathRe, msgRe) => {
    const r = check(id, v);
    assert.equal(r.valid, false, `${id} must refuse ${JSON.stringify(v).slice(0, 120)}`);
    if (pathRe) assert.ok(r.errors.some(e => pathRe.test(e.path) && (!msgRe || msgRe.test(e.message))), `${id}: ${JSON.stringify(r.errors)}`);
};

for (const id of ['media.sound-create-request', 'media.sound-live-result']) {
    const e = c.resolve(`${id}@1`);
    assert.equal(e.owner, 'media');
    assert.equal(e.visibility, 'public');
    assert.equal(e.status, 'planned', `${id} stays planned until Media validates with it`);
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(FIX, id, kind);
        const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
        assert.ok(files.length > 0, `${id} has ${kind} fixtures`);
        for (const f of files) assert.equal(check(id, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))).valid, kind === 'valid', `${id} ${kind}/${f}`);
    }
}

// Create: the body is the Tuesday recipe as the plan writes it, plus a title and a visibility.
const tuesday = read('media.sound-recipe', 'valid', 'plan-4-2-tuesday');
const create = read('media.sound-create-request', 'valid', 'plan-4-2-tuesday');
assert.deepEqual(create.recipe, tuesday);
refused('media.sound-create-request', { ...create, recipe: undefined }, /^$|^\/$/);
refused('media.sound-create-request', { ...create, title: '' }, /^\/title$/);
refused('media.sound-create-request', { ...create, title: 'x'.repeat(201) }, /^\/title$/);
refused('media.sound-create-request', { ...create, allow_remix: true });          // not part of this body
// The recipe rules JSON Schema cannot hold apply inside the body too, with the path into it.
const part = tuesday.parts[0];
refused('media.sound-create-request', { recipe: { v: 1, parts: [{ ...part, to_ms: part.from_ms + 249 }] } }, /^\/recipe\/parts\/0$/, /at least 250 ms/);
refused('media.sound-create-request', { recipe: { ...tuesday, parts: [{ ...part, join: { gap_ms: 400 } }, ...tuesday.parts.slice(1)] } }, /^\/recipe\/parts\/0\/join$/);
refused('media.sound-create-request', { recipe: { ...tuesday, title: 'x'.repeat(33 * 1024) } });
for (const field of ['pitch', 'formant', 'reverse', 'voice', 'tts']) refused('media.sound-create-request', { recipe: { v: 1, parts: [{ ...part, [field]: 1 }] } });

// Live cut: the sound is the plan's { id, status } and the range is one non-empty stretch of the broadcast.
const live = read('media.sound-live-result', 'valid', 'plan-4-2-last-30s');
assert.deepEqual(live.sound, read('media.sound', 'valid', 'plan-4-2-live'));
const range = (a, b) => ({ ...live, range: `med_01JFA6X2Q8M4T7VBN3K9R5WZCD:${a}-${b}` });
assert.ok(check('media.sound-live-result', range(1000, 1250)).valid, 'a 250 ms cut is the shortest');
assert.ok(check('media.sound-live-result', range(0, 30 * 60000)).valid, 'a 30 min cut is the longest');
refused('media.sound-live-result', range(1000, 1249), /^\/range$/, /at least 250 ms/);
refused('media.sound-live-result', range(0, 30 * 60000 + 1), /^\/range$/, /at most/);
refused('media.sound-live-result', range(5000, 5000), /^\/range$/, /non-empty/);
refused('media.sound-live-result', { ...live, range: 'med_01JFA6X2Q8M4T7VBN3K9R5WZCD:3690000' }, /^\/range$/);
refused('media.sound-live-result', { ...live, behind_live_ms: 1.5 }, /^\/behind_live_ms$/);
refused('media.sound-live-result', { ...live, sound: { id: live.sound.id, status: 'deleted' } }, /^\/sound\/status$/);
refused('media.sound-live-result', { ...live, sound: { ...live.sound, moments: [live.range, live.range] } }, /^\/sound\/moments$/, /exactly \[range\]/);
refused('media.sound-live-result', { ...live, sound: { ...live.sound, cuts: [{ at_ms: 10, kind: 'join', from: 'med_01JFA6X2Q8M4T7VBN3K9R5WZCD:1' }, { at_ms: 5, kind: 'join', from: 'med_01JFA6X2Q8M4T7VBN3K9R5WZCD:2' }] } }, /^\/sound\/cuts\/1\/at_ms$/);
// Past 2^53 - 1 a double rounds the ms, so a 249 ms or a 30 min + 1 ms cut measured as 250 ms or 30 min;
// a recipe part cannot name such a ms either.
refused('media.sound-live-result', range('9999999999999001', '9999999999999250'), /^\/range$/, /at most at 9007199254740991/);
refused('media.sound-live-result', range('9999999998000000', String(9999999998000000 + 30 * 60000 + 1)), /^\/range$/);
refused('media.sound-live-result', range('9007199254740991', '9007199254741241'), /^\/range$/);
assert.ok(check('media.sound-live-result', range(Number.MAX_SAFE_INTEGER - 250, Number.MAX_SAFE_INTEGER)).valid, 'the last safe ms is a part ms');
// The sound's one moment is the range as text, as a quote's moment is (main's rule): a zero-padded range is
// another string for every consumer that keys on it, so it is refused, however its moment is written.
const S = 'med_01JFA6X2Q8M4T7VBN3K9R5WZCD';
refused('media.sound-live-result', range('01000', '01250'), /^\/range$/, /leading zeros/);
refused('media.sound-live-result', range('1000', '01250'), /^\/range$/, /leading zeros/);
refused('media.sound-live-result', range('00', '250'), /^\/range$/, /leading zeros/);
refused('media.sound-live-result', { ...range('01000', '01250'), sound: { ...live.sound, moments: [`${S}:1000-1250`] } }, /^\/range$/);
refused('media.sound-live-result', { ...range('01000', '01250'), sound: { ...live.sound, moments: [`${S}:01000-01250`] } }, /^\/range$/);
refused('media.sound-live-result', { ...range(1000, 1250), sound: { ...live.sound, moments: [`${S}:01000-01250`] } }, /^\/sound\/moments$/, /exactly \[range\]/);
assert.ok(check('media.sound-live-result', { ...range(1000, 1250), sound: { ...live.sound, moments: [`${S}:1000-1250`] } }).valid, 'the moment is the range');
assert.ok(check('media.sound-live-result', range(0, 250)).valid, 'a range from the broadcast\'s first ms');
refused('media.sound-live-result', { ...range(1000, 1250), sound: { ...live.sound, moments: [`${S}:1000-1251`] } }, /^\/sound\/moments$/);
refused('media.sound-live-result', { ...range(1000, 1250), sound: { ...live.sound, moments: ['med_01JFA6X2Q8M4T7VBN3K9R5WZCE:1000-1250'] } }, /^\/sound\/moments$/);
refused('media.sound-live-result', { ...range(1000, 1250), sound: { ...live.sound, moments: [] } }, /^\/sound\/moments$/);
// The sound's recipe, when it is there, is the one part the range names.
const cut = { src: S, from_ms: 3690000, to_ms: 3720000 };
assert.ok(check('media.sound-live-result', { ...live, sound: { ...live.sound, recipe: { v: 1, parts: [cut] } } }).valid, 'the recipe is the range');
refused('media.sound-live-result', { ...live, sound: { ...live.sound, recipe: { v: 1, parts: [{ ...cut, from_ms: 3600000 }] } } }, /^\/sound\/recipe\/parts$/);
refused('media.sound-live-result', { ...live, sound: { ...live.sound, recipe: { v: 1, parts: [{ ...cut, src: 'med_01JFA6X2Q8M4T7VBN3K9R5WZCE' }] } } }, /^\/sound\/recipe\/parts$/);
refused('media.sound-live-result', { ...live, sound: { ...live.sound, recipe: { v: 1, parts: [cut, { ...cut, from_ms: 3700000 }] } } }, /^\/sound\/recipe\/parts$/);

console.log('media-sound-bodies: the sound create request and the live-cut result hold');
