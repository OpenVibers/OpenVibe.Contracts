'use strict';
// Input aimed at a desk's picture (plan new 170): bot.command@1's input takes an optional seq, the frame.seq of the
// desk picture that x and y were aimed at. Link maps the point with that picture's own size and answers nack expired
// when the desk shows another picture now. Bot checks every machine command against this schema, so without seq here
// Run and Computer could not send it at all. It is only for a point on a desk; a missing seq is unchanged.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'bot.command@1';
const ok = (value) => contracts.validate(ref, { v: 1, type: 'command', id: 'op-1', kind: 'input', value }).valid;
const click = (extra) => ({ action: 'click', x: 320, y: 200, desk: 'desk-research', seq: 4, ...extra });

const entry = contracts.catalog.find((c) => c.id === 'bot.command');
// 1.2.0 (browser routine), 1.3.0 (fs send) and 1.4.0 (the planned speech value) came first on main; seq is the next
// minor, 1.5.0, or any later one.
const atLeast = (v, min) => { const a = v.split('.').map(Number), b = min.split('.').map(Number); return a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] >= b[2])); };
assert.ok(atLeast(entry.version, '1.5.0'), 'bot.command@1 carries the additive seq version');
assert.ok(/^1\.5\.0, on a desk/.test(contracts.schema(ref).allOf.find((c) => c.if.properties.kind.const === 'input').then.properties.value.properties.seq.description), 'seq names the version it came in');
// What main added before seq stays: the browser routine, fs send and the planned speech value.
assert.strictEqual(contracts.validate(ref, read('fixtures/bot.command/valid/browser-routine.json')).valid, true, 'a browser routine stays valid');
assert.strictEqual(contracts.validate(ref, read('fixtures/bot.command/valid/fs-send.json')).valid, true, 'an fs send stays valid');
assert.strictEqual(contracts.validate(ref, read('fixtures/bot.command/invalid/ai-speech-planned.json')).valid, false, 'the planned speech value stays refused');
assert.ok(contracts.schema(ref).$defs && contracts.schema(ref).$defs.ai_speech, 'the planned speech value stays published');

assert.strictEqual(contracts.validate(ref, read('fixtures/bot.command/valid/input-click-aimed-at-picture.json')).valid, true, 'a click aimed at a picture validates');
for (const f of ['input-seq-on-type.json', 'input-seq-own-screen.json', 'input-seq-zero.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/bot.command/invalid/${f}`)).valid, false, `${f} is refused`);
}

// Every point action may name its picture, on a named desk or the private one, with or without the picture's size.
for (const action of ['move', 'click', 'double_click', 'right_click']) assert.strictEqual(ok(click({ action })), true, `${action} takes seq`);
assert.strictEqual(ok(click({ action: 'scroll', dy: 3 })), true, 'a scroll at a point takes seq');
assert.strictEqual(ok(click({ desk: 'private' })), true, 'the private desk takes seq');
assert.strictEqual(ok(click({ width: 640, height: 400 })), true, 'seq with the picture\'s size');
// Link numbers start at a random point below 2**52; every number up to the largest exact integer passes.
assert.strictEqual(ok(click({ seq: 2 ** 52 - 1 })), true, 'a large Link number is allowed');
assert.strictEqual(ok(click({ seq: Number.MAX_SAFE_INTEGER })), true, 'the largest exact integer is allowed');

// Anything else is refused at Bot's gate, before it reaches a machine.
assert.strictEqual(ok(click({ seq: 0 })), false, 'pictures are numbered from 1');
assert.strictEqual(ok(click({ seq: -1 })), false, 'a negative seq is refused');
assert.strictEqual(ok(click({ seq: 1.5 })), false, 'a fractional seq is refused');
assert.strictEqual(ok(click({ seq: '4' })), false, 'a seq in a string is refused');
assert.strictEqual(ok(click({ seq: true })), false, 'a boolean seq is refused');
assert.strictEqual(ok(click({ seq: null })), false, 'a null seq is refused');
assert.strictEqual(ok(click({ seq: Number.MAX_SAFE_INTEGER + 2 })), false, 'a number past exact integers is refused');
assert.strictEqual(ok(click({ desk: 'main' })), false, 'the person\'s own screen has no numbered pictures');
const { desk: _desk, ...noDesk } = click();
assert.strictEqual(ok(noDesk), false, 'without a desk the input goes to the person\'s screen: refused');
const { x: _x, ...noX } = click();
assert.strictEqual(ok(noX), false, 'seq needs a point: x');
const { y: _y, ...noY } = click();
assert.strictEqual(ok(noY), false, 'seq needs a point: y');
assert.strictEqual(ok({ action: 'scroll', dy: 3, desk: 'desk-research', seq: 4 }), false, 'a scroll without a point takes no seq');
assert.strictEqual(ok({ action: 'type', text: 'hello', desk: 'desk-research', seq: 4 }), false, 'typing takes no seq');
assert.strictEqual(ok({ action: 'key', keys: 'Return', desk: 'desk-research', seq: 4 }), false, 'a key takes no seq');

// Without seq nothing changes: the old fixtures, and typing on a desk or a click on the person's own screen.
for (const f of ['input-click.json', 'input-click-private-desk.json', 'input-key.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/bot.command/valid/${f}`)).valid, true, `${f} still validates`);
}
assert.strictEqual(ok({ action: 'type', text: 'hello', desk: 'desk-research' }), true, 'typing on a desk is unchanged');
assert.strictEqual(ok({ action: 'click', x: 1, y: 2, desk: 'main' }), true, 'a click on the person\'s own screen is unchanged');
assert.strictEqual(ok({ action: 'scroll', dy: -2 }), true, 'a scroll without a point is unchanged');

// The schema says what expired means, so a caller retakes the picture instead of repeating a timeout.
const input = contracts.schema(ref).allOf.find((c) => c.if.properties.kind.const === 'input').then.properties.value;
assert.ok(/nack with the fault code expired and nothing moves/.test(input.properties.seq.description), 'expired is a nack and nothing moved');
assert.ok(/take a new picture \(screen\) and send the input again/.test(input.properties.seq.description), 'the caller takes a new picture');
assert.ok(/not result expired/.test(input.properties.seq.description), 'a timeout is not the same as a stale picture');
const bundle = read('generated/json-schema/bundle.json');
const published = bundle.contracts['bot.command'].schema.allOf.find((c) => c.if.properties.kind.const === 'input').then.properties.value;
assert.ok(published.properties.seq && published.then.required.includes('desk'), 'the generated JSON Schema carries seq and its rules');

console.log('bot command input seq: all checks passed');
