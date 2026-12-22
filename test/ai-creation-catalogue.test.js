'use strict';
// ai.creation@1 1.1.0: a catalogue entry may say what kind of thing comes back, what a person needs
// first, where the result lands and the proof that this exact creation makes it. Entries written
// before 1.1.0 stay valid; a "verified" entry must name its check, and a kind AI does not make
// (a video) is refused rather than borrowed from a neighbouring proof.
const assert = require('node:assert/strict');
const { validate, catalog } = require('..');
const legacy = require('../fixtures/ai.creation/valid/blog-post.json');
const typed = require('../fixtures/ai.creation/valid/blog-post-typed.json');
const uncertain = require('../fixtures/ai.creation/valid/uncertain.json');
const ref = 'ai.creation@1';
let n = 0;

function check(value, valid, label, path) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (path) assert.ok(result.errors.some((e) => String(e.path).startsWith(path)), `${label}: expected an error at ${path}, got ${JSON.stringify(result.errors)}`);
    n++;
}
function edit(base, change) {
    const v = structuredClone(base);
    change(v);
    return v;
}

assert.equal(catalog.find((c) => c.id === 'ai.creation').version, '1.1.0');
check(legacy, true, 'an entry from before 1.1.0');
check(typed, true, 'a typed, verified entry with prerequisites and a destination');
check(uncertain, true, 'an entry with no proof of its own stays uncertain');
check(JSON.parse(JSON.stringify(typed)), true, 'the serialized public answer');
const list = validate('ai.creation-list@1', { creations: [legacy, typed, uncertain], count: 3, generated_at: '2026-12-22T00:00:00Z' });
assert.equal(list.valid, true, `a list mixing old and new entries: ${JSON.stringify(list.errors)}`);
n++;

// Evidence: verified needs the check that produced it; a neighbouring tool's proof is not a status.
check(edit(typed, (v) => { delete v.evidence.check; }), false, 'verified without a check', '/evidence');
check(edit(typed, (v) => { v.evidence.status = 'assumed'; }), false, 'an unknown evidence status', '/evidence/status');
check(edit(typed, (v) => { v.evidence.result_contract = 'ai.file@1'; }), true, 'a result contract');
check(edit(typed, (v) => { v.evidence.result_contract = 'ai.file'; }), false, 'a result contract without its major', '/evidence/result_contract');
check(edit(typed, (v) => { v.evidence.extra = true; }), false, 'an unknown evidence field', '/evidence');
check(edit(uncertain, (v) => { v.evidence.note = ''; }), false, 'an empty note', '/evidence/note');

// Type: only kinds AI makes today.
for (const kind of ['post', 'article', 'outline', 'image', 'icon', 'caption', 'alt_text', 'summary', 'comparison', 'analysis', 'documentation', 'app', 'recipe', 'check', 'text']) {
    check(edit(typed, (v) => { v.artifact_type = kind; }), true, `kind ${kind}`);
}
for (const kind of ['video', 'audio', '', null, 7]) check(edit(typed, (v) => { v.artifact_type = kind; }), false, `kind ${kind}`, '/artifact_type');

// Prerequisites: typed codes with plain words, no repeats, no free-form extras.
check(edit(typed, (v) => { v.prerequisites = []; }), true, 'nothing else needed');
check(edit(typed, (v) => { v.prerequisites[0].code = 'be_staff'; }), false, 'an unknown prerequisite', '/prerequisites/0/code');
check(edit(typed, (v) => { delete v.prerequisites[0].text; }), false, 'a prerequisite without words', '/prerequisites/0');
check(edit(typed, (v) => { v.prerequisites.push(v.prerequisites[0]); }), false, 'a repeated prerequisite', '/prerequisites');
check(edit(typed, (v) => { v.prerequisites[0].text = 'x'.repeat(161); }), false, 'an overlong prerequisite', '/prerequisites/0/text');

// Destination: a product that keeps it and how it lands; AI never publishes.
check(edit(typed, (v) => { v.destination = { product: 'media', lands_as: 'saved' }; }), true, 'a bare destination');
check(edit(typed, (v) => { v.destination.lands_as = 'published'; }), false, 'AI never publishes', '/destination/lands_as');
check(edit(typed, (v) => { v.destination.product = 'elsewhere'; }), false, 'an unknown product', '/destination/product');
check(edit(typed, (v) => { v.destination.url = 'http://openvibe.blog/drafts'; }), false, 'a plain-http destination', '/destination/url');
check(edit(typed, (v) => { delete v.destination.lands_as; }), false, 'a destination without how it lands', '/destination');

// The fields from before 1.1.0 keep their rules.
check(edit(typed, (v) => { delete v.access; }), false, 'access is still required');
check(edit(typed, (v) => { v.surprise = 1; }), false, 'still no unknown fields');

console.log(`ai.creation@1 typed catalogue entries: ${n} validation cases passed`);
