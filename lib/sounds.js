'use strict';

// The sound contracts' rules that compare two values (plan audio 1222 §3.1, §4). JSON Schema holds the
// shapes; these hold the ranges, so Media, the SDK and Studio refuse the same recipe the same way.
const error = (path, message) => ({ path, message });
const MIN_PART_MS = 250;            // shorter parts are how words get spliced together
const MAX_PART_MS = 30 * 60 * 1000;
const MAX_SOURCES = 16;
const MAX_BODY_BYTES = 32 * 1024;

function recipe(value) {
    if (Buffer.byteLength(JSON.stringify(value)) > MAX_BODY_BYTES) return error('/', `must be at most ${MAX_BODY_BYTES} bytes`);
    const sources = new Set(value.bed ? [value.bed.src] : []);
    for (const [i, part] of value.parts.entries()) {
        const at = `/parts/${i}`;
        const len = part.to_ms - part.from_ms;
        if (len <= 0) return error(`${at}/to_ms`, 'must be greater than from_ms');
        if (len < MIN_PART_MS) return error(at, `must be at least ${MIN_PART_MS} ms long`);
        if (len > MAX_PART_MS) return error(at, `must be at most ${MAX_PART_MS} ms long`);
        if (i === 0 && part.join) return error(`${at}/join`, 'the first part has nothing to join');
        if (part.join && part.join.crossfade_ms) {
            const prev = value.parts[i - 1];
            if (part.join.crossfade_ms >= Math.min(len, prev.to_ms - prev.from_ms)) return error(`${at}/join/crossfade_ms`, 'must be shorter than both parts it joins');
        }
        for (const [j, m] of (part.mute || []).entries()) {
            if (!(m.from_ms < m.to_ms)) return error(`${at}/mute/${j}/to_ms`, 'must be greater than from_ms');
            if (m.to_ms > len) return error(`${at}/mute/${j}/to_ms`, 'must lie inside its part (part time)');
        }
        sources.add(part.src);
    }
    if (sources.size > MAX_SOURCES) return error('/parts', `must name at most ${MAX_SOURCES} distinct sources`);
    return null;
}

const MOMENT = /^(med_[0-9A-HJKMNP-TV-Z]{26}):(\d+)-(\d+)$/;

function checkSound(id, value) {
    if (id === 'media.sound-recipe') return recipe(value);
    if (id === 'media.sound') {
        for (const [i, m] of (value.moments || []).entries()) {
            const [, , a, b] = MOMENT.exec(m);
            if (!(Number(a) < Number(b))) return error(`/moments/${i}`, 'must be a non-empty range');
        }
        const cuts = value.cuts || [];
        for (let i = 1; i < cuts.length; i++) if (cuts[i].at_ms < cuts[i - 1].at_ms) return error(`/cuts/${i}/at_ms`, 'cuts must be in time order');
        if (value.recipe) {
            const bad = recipe(value.recipe);
            if (bad) return error('/recipe' + (bad.path === '/' ? '' : bad.path), bad.message);
        }
    }
    if (id === 'media.sound-create-request') {
        const bad = recipe(value.recipe);
        if (bad) return error('/recipe' + (bad.path === '/' ? '' : bad.path), bad.message);
    }
    if (id === 'media.sound-live-result') {
        // A live cut is one part of one broadcast, so it has a part's bounds, a part's ms (whole numbers a
        // double holds exactly, so the length below is exact) and is the sound's one moment and one part.
        const [, src, a, b] = MOMENT.exec(value.range);
        const from = Number(a), to = Number(b);
        if (to > Number.MAX_SAFE_INTEGER) return error('/range', `must end at most at ${Number.MAX_SAFE_INTEGER} ms`);
        const len = to - from;
        if (len <= 0) return error('/range', 'must be a non-empty range');
        if (len < MIN_PART_MS) return error('/range', `must be at least ${MIN_PART_MS} ms long`);
        if (len > MAX_PART_MS) return error('/range', `must be at most ${MAX_PART_MS} ms long`);
        const same = (s, f, t) => s === src && f === from && t === to;
        const moments = value.sound.moments;
        const one = moments && moments.length === 1 && MOMENT.exec(moments[0]);
        if (moments && !(one && same(one[1], Number(one[2]), Number(one[3])))) return error('/sound/moments', 'must be exactly [range]');
        const parts = value.sound.recipe && value.sound.recipe.parts;
        if (parts && !(parts.length === 1 && same(parts[0].src, parts[0].from_ms, parts[0].to_ms))) return error('/sound/recipe/parts', 'must be exactly one part, the range');
        const bad = checkSound('media.sound', value.sound);
        if (bad) return error('/sound' + bad.path, bad.message);
    }
    if (id === 'media.sound-peaks') {
        if (!(value.from_ms < value.to_ms)) return error('/to_ms', 'must be greater than from_ms');
        if (value.to_ms > value.duration_ms) return error('/to_ms', 'must not pass duration_ms');
        if (value.samples_per_pixel * 1000 !== value.sample_rate * value.bucket_ms) return error('/samples_per_pixel', 'must be sample_rate × bucket_ms / 1000');
        if (value.data.length !== 2 * value.length * value.channels) return error('/data', 'must hold 2 × length × channels values');
    }
    if (id === 'media.sound-quote-result') {
        if (!(value.from_ms < value.to_ms)) return error('/to_ms', 'must be greater than from_ms');
        const [, , a, b] = MOMENT.exec(value.moment);
        if (Number(a) !== value.from_ms || Number(b) !== value.to_ms) return error('/moment', 'must name from_ms-to_ms');
    }
    return null;
}

module.exports = { checkSound, MIN_PART_MS, MAX_PART_MS, MAX_SOURCES, MAX_BODY_BYTES };
