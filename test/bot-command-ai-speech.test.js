'use strict';
// Read-aloud in a voice on the person's own Link machine (plan new 141): the planned speech value of bot.command@1's ai
// kind, { model, input, voice, speed? }, beside a chat and embeddings. It is planned, not shipped: no Link answers it yet.
// The words are one finished answer's speakable text, at most the Frame's 1000 characters; the speed is the person's
// read-aloud rate; the volume stays in the browser and is never sent.
//
// It is published as $defs.ai_speech and bot.command@1 itself still refuses it. OpenVibe.Bot's gate is
// validate('bot.command@1'), and the code after it (server/realtime.js computerSummary, aiMeterMeta) reads an ai value
// whose input is not a list as a chat: a Bot pinned to a release that accepted the speech value threw
// "Cannot read properties of undefined (reading 'length')" on it and answered POST /api/v1/machines/:id/commands with a
// 500, unaudited, where today it answers refused bot.invalid_input. The release that ships with Bot's speech handling
// moves the value into the ai kind's oneOf.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');
const { ajv } = require('../lib/registry');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'bot.command@1';
const cmd = (value) => ({ v: 1, type: 'command', id: 'op-1', kind: 'ai', value });
const accepted = (value) => contracts.validate(ref, cmd(value)).valid;
const planned = ajv.getSchema(`${contracts.resolve(ref).$id}#/$defs/ai_speech`);
assert.ok(planned, 'the planned speech value is published as $defs.ai_speech');
const ok = (value) => planned(value);
const speech = (extra) => ({ model: 'kokoro', input: 'The build passed.', voice: 'af_heart', ...extra });

const entry = contracts.catalog.find((c) => c.id === 'bot.command');
// 1.2.0 (plan 310, the browser routine) and 1.3.0 (plan 129, fs send) were taken on main: speech is the next minor,
// 1.4.0. At least, not exactly, so the next additive minor does not break this check.
const atLeast = (v, min) => { const a = v.split('.').map(Number), b = min.split('.').map(Number); for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]; return true; };
assert.ok(atLeast(entry.version, '1.4.0'), 'bot.command@1 carries the additive speech version');
assert.ok(/since bot\.command@1 1\.4\.0/.test(contracts.schema(ref).$defs.ai_speech.description), 'the speech value names the version it came in');

// While it is planned, the command itself refuses every speech value: a Bot pinned to this release answers it with a
// clean refusal instead of reading it as a chat.
const fixture = read('fixtures/bot.command/invalid/ai-speech-planned.json');
assert.strictEqual(ok(fixture.value), true, 'the planned speech value has the published shape');
assert.strictEqual(contracts.validate(ref, fixture).valid, false, 'bot.command@1 refuses a speech command while it is planned');
for (const extra of [{}, { speed: 0.5 }, { speed: 2 }, { input: 'x'.repeat(1000) }]) {
    assert.strictEqual(ok(speech(extra)), true, `${JSON.stringify(Object.keys(extra))} fits the planned shape`);
    assert.strictEqual(accepted(speech(extra)), false, 'and the command still refuses it');
}

for (const f of ['ai-speech-no-voice.json', 'ai-speech-too-long.json', 'ai-speech-volume.json', 'ai-speech-too-fast.json']) {
    const bad = read(`fixtures/bot.command/invalid/${f}`);
    assert.strictEqual(contracts.validate(ref, bad).valid, false, `${f} is refused`);
    assert.strictEqual(ok(bad.value), false, `${f} does not fit the planned shape either`);
}

assert.strictEqual(ok(speech()), true, 'the speed may be left out');
assert.strictEqual(ok(speech({ speed: 0.5 })), true, 'the slowest read-aloud rate is allowed');
assert.strictEqual(ok(speech({ speed: 2 })), true, 'the fastest read-aloud rate is allowed');
assert.strictEqual(ok(speech({ input: 'x'.repeat(1000) })), true, '1000 characters, the Frame\'s limit, is allowed');
assert.strictEqual(ok(speech({ input: 'x'.repeat(1001) })), false, '1001 characters are refused');
assert.strictEqual(ok(speech({ input: '' })), false, 'empty words are refused');
assert.strictEqual(ok(speech({ input: ['The build passed.'] })), false, 'speech reads one text, not a list');
assert.strictEqual(ok(speech({ voice: 'af heart; rm -rf' })), false, 'a voice is a plain id');
assert.strictEqual(ok(speech({ messages: [{ role: 'user', content: 'hi' }] })), false, 'speech and a chat do not mix');
assert.strictEqual(ok(speech({ format: 'wav' })), false, 'nothing beyond model, input, voice and speed');

// The chat and the embeddings values stay exactly as they were.
for (const f of ['ai-chat.json', 'ai-chat-tools.json', 'ai-embed.json', 'ai-embed-images.json']) {
    assert.strictEqual(contracts.validate(ref, read(`fixtures/bot.command/valid/${f}`)).valid, true, `${f} still validates`);
}
assert.strictEqual(accepted({ model: 'bge-small-en-v1.5', input: ['a text'], voice: 'af_heart' }), false, 'embeddings take no voice');

// Every ai value bot.command@1 accepts is a chat (messages) or embeddings (input as a list), the two Bot tells apart.
const variants = contracts.schema(ref).allOf.find((c) => c.if.properties.kind.const === 'ai').then.properties.value.oneOf;
for (const v of variants) {
    assert.ok(v.required.includes('messages') || (v.properties.input && v.properties.input.type === 'array'), 'an accepted ai value is a chat or embeddings');
}

// Planned, not shipped: the schema says so, and the generated artifacts carry it as a definition, not an accepted value.
const def = contracts.schema(ref).$defs.ai_speech;
assert.ok(/planned: no Link answers it yet/.test(def.description), 'the speech value is marked as planned');
assert.ok(/never sent/.test(def.description) && !def.properties.volume, 'the volume is never sent');
const bundle = read('generated/json-schema/bundle.json');
const published = bundle.contracts['bot.command'].schema;
assert.ok(published.$defs && published.$defs.ai_speech, 'the generated JSON Schema carries the planned speech value');
const publishedAi = published.allOf.find((c) => c.if.properties.kind.const === 'ai').then.properties.value.oneOf;
assert.ok(!publishedAi.some((v) => v.required.includes('voice')), 'the generated JSON Schema does not accept it yet');

console.log('bot command ai speech: all checks passed');
