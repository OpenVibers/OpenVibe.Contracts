'use strict';
// Plan item 310: an approved routine reaches the person's Link as a bot.command@1 browser `routine`, and its answer is a
// masked receipt. Bot refuses every machine command its released bot.command@1 does not validate (after taking out the
// task's `origins`), so the command shape here is what lets Actor send a routine at all. The routine-only fields never
// ride on another browser action, a routine never carries an address or a free selector, and a receipt never carries an
// input value or page text.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const fixture = (id, name) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'fixtures', id, 'valid', name), 'utf8'));
const routine = fixture('link.browser-routine', 'send-note.json');
const frame = (value) => ({ v: 1, seq: 0, ts: 0, type: 'command', id: 'op-1', kind: 'browser', value });
const command = (value) => contracts.validate('bot.command@1', frame(value)).valid;
const shape = (r) => contracts.validate('link.browser-routine@1', r).valid;
const receipt = (r) => contracts.validate('link.browser-routine-receipt@1', r).valid;
const edit = (fn) => { const r = JSON.parse(JSON.stringify(routine)); fn(r); return r; };
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

// What Bot's gate does with a machine command (OpenVibe.Bot server/realtime.js): origins out, then bot.command@1.
const botAccepts = (value) => { const { origins: _boundary, ...rest } = value; return command(rest); };
ok(botAccepts({ action: 'routine', routine, inputs: { note: 'hello' }, origins: ['https://example.org'], desk: 'desk-ab12' }), 'Bot passes a routine on a named desk, inside the task origins');
ok(command({ action: 'routine', routine, inputs: { note: 'hello' }, resume: 'Zx3_k9-QmLp2Rt7vWy4nAb', confirm: ['send'] }), 'a resume that confirms a step');
ok(command({ action: 'routine', routine: edit((r) => { delete r.inputs; r.steps.splice(0, 1); }) }), 'a routine that types nothing needs no inputs');
ok(!command({ action: 'routine', inputs: { note: 'hello' } }), 'routine needs the routine');
for (const [k, v] of Object.entries({ url: 'https://example.org/', selector: '#send', text: 'Send', key: 'Enter', max_width: 800 })) {
    ok(!command({ action: 'routine', routine, inputs: { note: 'hello' }, [k]: v }), `a routine never takes ${k}: it acts only through its own steps`);
}
const others = { open: { url: 'https://example.org/' }, click: { selector: '#send' }, fill: { selector: '#q', text: 'x' }, press: { key: 'Enter' }, back: {}, read: {}, screenshot: {}, close: {} };
for (const [action, base] of Object.entries(others)) {
    ok(command({ action, ...base }), `${action} still validates`);
    for (const [k, v] of Object.entries({ routine, inputs: { note: 'x' }, resume: 'Zx3_k9-QmLp2Rt7vWy4nAb', confirm: ['send'] })) {
        ok(!command({ action, ...base, [k]: v }), `${action} refuses ${k}`);
    }
}
ok(!command({ action: 'routine', routine, inputs: { 'Not a name': 'x' } }), 'an input is named like a step');
ok(!command({ action: 'routine', routine, inputs: { note: 'a\u0000b' } }), 'an input value has no NUL');
ok(!command({ action: 'routine', routine, inputs: { note: 'x'.repeat(2001) } }), 'an input value is at most 2000 characters, as a fill');
ok(!command({ action: 'routine', routine, resume: 'short' }), 'resume is the Link\'s token');
ok(!command({ action: 'routine', routine, confirm: ['send', 'send'] }), 'a step is confirmed once');
ok(!command({ action: 'routine', routine: edit((r) => { r.steps[1].heal = true; }) }), 'the command refuses a routine its own schema refuses');

// The routine: exact, bounded, never healed.
ok(shape(routine), 'the fixture routine is valid');
ok(!shape(edit((r) => { delete r.steps[1].expect; })), 'a click needs expect');
ok(!shape(edit((r) => { delete r.steps[2].expect; })), 'a press needs expect');
ok(shape(edit((r) => { r.steps.push({ id: 'again', do: 'fill', match: [['#note']], input: 'note', expect: { text: 'Saved' } }); })), 'a fill may have expect');
ok(!shape(edit((r) => { delete r.steps[0].input; })), 'a fill names its input');
ok(!shape(edit((r) => { delete r.steps[0].match; })), 'a fill names its element');
ok(!shape(edit((r) => { delete r.steps[1].match; })), 'a click names its element');
ok(!shape(edit((r) => { r.steps[1].key = 'Enter'; })), 'a click takes no key');
ok(!shape(edit((r) => { r.steps[2].input = 'note'; })), 'a press types no input');
ok(!shape(edit((r) => { r.steps[0].match = [['a'], ['b'], ['c'], ['d'], ['e']]; })), 'at most four candidates');
ok(!shape(edit((r) => { r.steps[0].match = [['#a\u0000']]; })), 'a selector has no NUL');
ok(!shape(edit((r) => { r.steps[0].match = [['   ']]; })), 'a selector is not blank');
ok(!shape(edit((r) => { r.steps[0].match = [[]]; })), 'a candidate has a selector');
ok(!shape(edit((r) => { r.steps[1].expect = { text: 'Sent', url: 'https://example.org/' }; })), 'expect is text or url, not both');
ok(!shape(edit((r) => { r.steps[1].expect = { url: 'http://example.org/' }; })), 'an expected url is https');
ok(!shape(edit((r) => { r.steps[1].id = 'Send'; })), 'a step id is a short lower-case name');
ok(!shape(edit((r) => { r.steps = []; })), 'a routine has a step');
ok(!shape(edit((r) => { r.steps = Array.from({ length: 51 }, (_, i) => ({ id: `s${i}`, do: 'press', key: 'Tab', expect: { text: 'x' } })); })), 'at most 50 steps');
ok(!shape(edit((r) => { r.version = 0; })), 'a version is from 1');
ok(!shape(edit((r) => { r.origin = 'https://Example.org'; })), 'the origin is the Link\'s exact lower-case form');
ok(!shape(edit((r) => { r.inputs = ['note', 'note']; })), 'an input is declared once');
ok(!shape(edit((r) => { r.values = { note: 'hello' }; })), 'a routine carries no input value');

// The receipt: masked.
const done = fixture('link.browser-routine-receipt', 'done.json');
const ambiguous = fixture('link.browser-routine-receipt', 'held-ambiguous.json');
ok(receipt(done) && receipt(ambiguous) && receipt(fixture('link.browser-routine-receipt', 'held-uncertain.json')), 'the fixture receipts are valid');
for (const hold of ['confirm', 'not_found', 'ambiguous', 'disabled', 'covered', 'outside_origin', 'left_origin', 'context', 'stopped', 'level', 'expired', 'lost']) {
    ok(receipt({ ...ambiguous, hold, counts: undefined, tries: undefined }), `the Link's hold ${hold}`);
}
ok(!receipt({ ...ambiguous, hold: 'healed' }), 'no other hold');
ok(!receipt({ ...ambiguous, text: 'Your balance is 40' }), 'no page text');
ok(!receipt({ ...ambiguous, inputs: { note: 'hello' } }), 'no input values');
ok(!receipt({ ...done, steps: [{ ...done.steps[0], value: 'hello' }] }), 'a fill row says chars, never what was typed');
ok(!receipt({ ...done, steps: [{ ...done.steps[1], chars: 5 }] }), 'only a fill counts characters');
ok(!receipt({ ...done, steps: [{ id: 'send', do: 'click', tries: 1 }] }), 'a done step says verified or sent');
ok(!receipt({ ...ambiguous, state: 'done' }), 'a done run has no hold');
ok(!receipt({ ...done, uncertain: { id: 'send', do: 'click', tries: 1 } }), 'a done run has no uncertain step');
ok(!receipt({ ...ambiguous, uncertain: { id: 'send', do: 'click', tries: 1 } }), 'only an uncertain hold names an uncertain step');
ok(!receipt({ ...ambiguous, hold: 'uncertain', counts: undefined, tries: undefined, uncertain: { id: 'send', do: 'click', tries: 1, outcome: 'verified' } }), 'an uncertain step is never verified');

// What the Link's routine.replay answers (Link #271, run with a fake driver): a selector the page cannot read counts -1,
// and a resume of an uncertain step that its stop, level, deadline or page change meets before it looks again keeps the
// step in `uncertain`, so the Link's next resume only looks at it (its held run keeps "uncertain" in out). A contract
// that refused these would have a validating consumer drop the receipt, or keep a hold that forgot the step may have
// happened and send it again.
ok(receipt({ routine: 'Send a note', version: 3, state: 'held', hold: 'not_found', at: 'type', checkpoint: 0, steps: [], tries: 1, counts: [-1], resume: 'Zx3_k9-QmLp2Rt7vWy4nAbCdEfGhIjKl' }), 'a selector the page cannot read counts -1');
ok(!receipt({ ...ambiguous, counts: [-2, 0] }), 'no count below -1');
for (const hold of ['context', 'left_origin', 'stopped', 'level', 'expired', 'lost']) {
    ok(receipt({ routine: 'Send a note', version: 3, state: 'held', hold, at: 'send', checkpoint: 1, steps: [], uncertain: { id: 'send', do: 'click', tries: 0 }, resume: 'Zx3_k9-QmLp2Rt7vWy4nAbCdEfGhIjKl' }), `a resume held ${hold} before it looked again keeps its uncertain step`);
}
for (const hold of ['confirm', 'not_found', 'disabled', 'covered', 'outside_origin']) {
    ok(!receipt({ ...ambiguous, hold, counts: undefined, uncertain: { id: 'send', do: 'click', tries: 0 } }), `a ${hold} hold names no uncertain step`);
}

console.log(`browser routine: Bot passes a routine command, the routine-only fields stay on routine, the routine and its receipt are bounded and masked (${n} checks)`);
