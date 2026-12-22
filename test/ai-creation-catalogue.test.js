'use strict';
// ai.creation@1 1.1.0: a catalogue entry may say what kind of thing comes back, what a person needs
// first, where the result lands and the proof that this exact creation makes it. Entries written
// before 1.1.0 stay valid; a "verified" entry must name its check, and a kind AI does not make
// (a video) is refused rather than borrowed from a neighbouring proof.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

// The two proof states are exclusive: verified carries a real check, uncertain carries no receipt.
for (const blank of ['   ', ' \t\n', '\u00a0\u00a0\u00a0', ' openvibe.ai ', 'openvibe.ai test.js ']) {
    check(edit(typed, (v) => { v.evidence.check = blank; }), false, `a blank or padded check ${JSON.stringify(blank)}`, '/evidence');
}
check(edit(typed, (v) => { v.evidence = { status: 'verified', check: 'a b' }; }), true, 'the shortest real check');
check(edit(typed, (v) => { v.evidence.note = 'Still unsure.'; }), false, 'a verified entry with an uncertain note', '/evidence');
check(edit(uncertain, (v) => { v.evidence.check = 'openvibe.ai test/creations.test.js'; }), false, 'an uncertain entry with a check', '/evidence');
check(edit(uncertain, (v) => { v.evidence.checked_at = '2026-12-22T00:00:00Z'; }), false, 'an uncertain entry with a checked_at', '/evidence');
check(edit(uncertain, (v) => { v.evidence.result_contract = 'ai.file@1'; }), true, 'an uncertain entry naming its intended contract');
check(edit(uncertain, (v) => { v.evidence = { status: 'uncertain' }; }), true, 'a bare uncertain entry');
check(edit(typed, (v) => { v.evidence = {}; }), false, 'evidence without a status', '/evidence');
check(edit(typed, (v) => { v.evidence = null; }), false, 'a null evidence (omit it instead)', '/evidence');
for (const [file, valid] of [['invalid/verified-blank-check.json', false], ['invalid/uncertain-with-receipt.json', false], ['invalid/verified-without-check.json', false]]) {
    check(require(`../fixtures/ai.creation/${file}`), valid, file, '/evidence');
}

// The generated TypeScript says the same: evidence is a union keyed on status, verified needs its
// check, and the uncertain branch has no check or checked_at to carry.
const dts = fs.readFileSync(path.join(__dirname, '../generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('export type AiCreation = (');
assert.ok(start >= 0, 'AiCreation is declared');
const decl = dts.slice(start, dts.indexOf('\n};\n', start));
const evidence = decl.slice(decl.indexOf('  evidence?:'));
assert.ok(evidence.length > 12, 'AiCreation declares evidence as optional');
const branches = evidence.split(/\n {4}\| \{/).slice(1).map((b) => b.replace(/\/\*\*[\s\S]*?\*\//g, ''));
assert.equal(branches.length, 2, `evidence is a union of two states: ${evidence}`);
const [verifiedTs, uncertainTs] = branches;
assert.match(verifiedTs, /\bstatus: "verified";/, 'the first state is verified');
assert.match(verifiedTs, /\bcheck: string;/, 'a verified state requires its check in TypeScript');
assert.match(uncertainTs, /\bstatus: "uncertain";/, 'the second state is uncertain');
assert.doesNotMatch(uncertainTs, /\bcheck\??:|\bchecked_at\??:/, 'an uncertain state has no check or checked_at in TypeScript');
assert.doesNotMatch(evidence, /"verified" \| "uncertain"/, 'status is not a loose enum beside optional receipts');
n += 6;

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
