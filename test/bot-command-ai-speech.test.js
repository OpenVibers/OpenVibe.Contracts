'use strict';
// Read-aloud in a voice on the person's own Link machine (plan new 141): bot.command@1's ai kind takes a third value,
// { model, input, voice, speed? }, beside a chat and embeddings. It is planned, not shipped: no Link answers it yet.
// The words are one finished answer's speakable text, at most the Frame's 1000 characters; the speed is the person's
// read-aloud rate; the volume stays in the browser and is never sent.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'bot.command@1';
const cmd = (value) => ({ v: 1, type: 'command', id: 'op-1', kind: 'ai', value });
const ok = (value) => contracts.validate(ref, cmd(value)).valid;
const speech = (extra) => ({ model: 'kokoro', input: 'The build passed.', voice: 'af_heart', ...extra });

const entry = contracts.catalog.find((c) => c.id === 'bot.command');
assert.strictEqual(entry.version, '1.2.0', 'bot.command@1 carries the additive speech version');

assert.strictEqual(contracts.validate(ref, read('fixtures/bot.command/valid/ai-speech.json')).valid, true, 'a speech command validates');
for (const f of ['ai-speech-no-voice.json', 'ai-speech-too-long.json', 'ai-speech-volume.json', 'ai-speech-too-fast.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/bot.command/invalid/${f}`)).valid, false, `${f} is refused`);
}

assert.strictEqual(ok(speech()), true, 'the speed may be left out');
assert.strictEqual(ok(speech({ speed: 0.5 })), true, 'the slowest read-aloud rate is allowed');
assert.strictEqual(ok(speech({ speed: 2 })), true, 'the fastest read-aloud rate is allowed');
assert.strictEqual(ok(speech({ input: 'x'.repeat(1000) })), true, '1000 characters, the Frame\'s limit, is allowed');
assert.strictEqual(ok(speech({ input: '' })), false, 'empty words are refused');
assert.strictEqual(ok(speech({ input: ['The build passed.'] })), false, 'speech reads one text, not a list');
assert.strictEqual(ok(speech({ voice: 'af heart; rm -rf' })), false, 'a voice is a plain id');
assert.strictEqual(ok(speech({ messages: [{ role: 'user', content: 'hi' }] })), false, 'speech and a chat do not mix');
assert.strictEqual(ok(speech({ format: 'wav' })), false, 'nothing beyond model, input, voice and speed');

// The chat and the embeddings values stay exactly as they were.
for (const f of ['ai-chat.json', 'ai-chat-tools.json', 'ai-embed.json', 'ai-embed-images.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/bot.command/valid/${f}`)).valid, true, `${f} still validates`);
}
assert.strictEqual(ok({ model: 'bge-small-en-v1.5', input: ['a text'], voice: 'af_heart' }), false, 'embeddings take no voice');

// Planned, not shipped: the schema says no Link answers it yet, and the generated artifacts carry it.
const variants = contracts.schema(ref).allOf.find((c) => c.if.properties.kind.const === 'ai').then.properties.value.oneOf;
const planned = variants.find((v) => v.required.includes('voice'));
assert.ok(planned && /planned: no Link answers it yet/.test(planned.description), 'the speech value is marked as planned');
assert.ok(/never sent/.test(planned.description) && !planned.properties.volume, 'the volume is never sent');
const bundle = read('generated/json-schema/bundle.json');
const published = bundle.contracts['bot.command'].schema.allOf.find((c) => c.if.properties.kind.const === 'ai').then.properties.value.oneOf;
assert.ok(published.some((v) => v.required.includes('voice')), 'the generated JSON Schema carries the speech value');

console.log('bot command ai speech: all checks passed');
