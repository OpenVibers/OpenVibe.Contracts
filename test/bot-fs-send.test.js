'use strict';
// Plan 129 (deliberate transfer of selected work): bot.command@1 1.3.0 lets an fs command send one file to another of
// the owner's own machines through Link Send. The receiving machine is named by its Link id, a send carries nothing
// but the path and that id, and no other file op may name a receiver.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'bot.command@1';
const to = 'lnk_01JAB2C3D4E5F6G7H8J9K0MNPQ';
const cmd = (value) => ({ v: 1, seq: 1, ts: 1, type: 'command', id: 'op-1', kind: 'fs', value });

// At least 1.3.0: a later additive minor (1.4.0, the planned speech value; 1.5.0, the desk input seq) keeps send, so the check pins its floor.
const atLeast = (v, min) => { const a = v.split('.').map(Number), b = min.split('.').map(Number); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
assert.ok(atLeast(c.catalog.find((e) => e.id === 'bot.command').version, '1.3.0'), 'bot.command@1 carries the additive send version');
assert.ok(c.schema(ref).description.includes('fs send'), 'the description says what a send does');

assert.ok(c.validate(ref, read('fixtures/bot.command/valid/fs-send.json')).valid, 'a send with a path and a machine validates');
for (const f of ['fs-send-no-target', 'fs-send-bad-target', 'fs-read-with-target', 'fs-send-with-content']) {
    assert.strictEqual(c.validate(ref, read(`fixtures/bot.command/invalid/${f}.json`)).valid, false, `${f} is refused`);
}
assert.ok(!c.validate(ref, cmd({ op: 'send', path: '/home/ada/a.txt', to: 'lnk_short' })).valid, 'to is a whole Link id');
assert.ok(!c.validate(ref, cmd({ op: 'send', path: '/home/ada/a.txt', to, offset: 0 })).valid, 'a send sends the whole file');
assert.ok(!c.validate(ref, cmd({ op: 'write', path: '/home/ada/a.txt', content_b64: 'aGk=', to })).valid, 'a write never names a receiver');
// What was valid before stays valid.
assert.ok(c.validate(ref, read('fixtures/bot.command/valid/fs-read.json')).valid, 'a read from before send stays valid');
assert.ok(c.validate(ref, cmd({ op: 'write', path: '/home/ada/a.txt', content_b64: 'aGk=', mode: 'create' })).valid, 'a write stays valid');
assert.ok(!c.validate(ref, cmd({ op: 'delete', path: '/home/ada' })).valid, 'fs still has no delete');
// 1.2.0 (main, plan 310) is the browser routine; send is the next minor, 1.3.0, and leaves the routine as it was.
assert.strictEqual(c.catalog.find((e) => e.id === 'bot.command-result').version, '1.1.2', 'bot.command-result@1 describes the send answer after the browser one');
assert.ok(c.validate(ref, read('fixtures/bot.command/valid/browser-routine.json')).valid, 'a browser routine stays valid');
assert.ok(!c.validate(ref, read('fixtures/bot.command/invalid/browser-routine-with-url.json')).valid, 'a routine still takes no url');
assert.ok(c.schema('bot.command-result@1').properties.data.description.includes('link.browser-routine-receipt@1'), 'the answer still describes a routine receipt');

// The answer names the relay item, so the transfer can be followed and undone.
assert.ok(c.schema('bot.command-result@1').properties.data.description.includes('snd_'), 'the answer names the relay item');
assert.ok(c.validate('bot.command-result@1', { v: 1, seq: 1, ts: 1, type: 'command_result', id: 'op-1', result: 'ack', data: { item: 'snd_0123456789abcdef0123456789abcdef', to, name: 'a.txt', bytes: 2 } }).valid, 'a send ack with its item');

const bundle = read('generated/json-schema/bundle.json');
const op = bundle.contracts['bot.command'].schema.allOf.find((b) => b.if.properties.kind.const === 'fs').then.properties.value.properties.op;
assert.ok(op.enum.includes('send'), 'the generated JSON Schema carries send');
console.log('bot fs send: all checks passed');
