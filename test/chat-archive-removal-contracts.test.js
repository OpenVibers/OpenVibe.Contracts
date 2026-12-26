'use strict';
/**
 * The public chat archive removal request (plan-public-chat-1218.md, the removal section): what a person sends
 * to have one message, or every message under a name, taken down from the archive.
 *   node test/chat-archive-removal-contracts.test.js
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ID = 'chat.archive-removal-request@1';
const ROOT = path.join(__dirname, '..');
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/chat.archive-removal-request', kind, name), 'utf8'));
const V = (value) => contracts.validate(ID, value).valid;

// the fixtures the repo checks
assert.equal(V(fixture('valid', 'message.json')), true, 'a guest asks for one message to come down');
assert.equal(V(fixture('valid', 'person.json')), true, 'a relayed user asks for the messages under a name');
assert.equal(V(fixture('valid', 'contact-email.json')), true, 'a person who gives an address is reached at it');
assert.equal(V(fixture('valid', 'contact-proof.json')), true, 'a person who proves the page is reached at it');
assert.equal(V(fixture('invalid', 'unknown-reason.json')), false, 'the reason is one the plan names');
assert.equal(V(fixture('invalid', 'not-an-archive-ref.json')), false, 'a message is named by its archive ref');
assert.equal(V(fixture('invalid', 'no-target.json')), false, 'a request says what it is about');
assert.equal(V(fixture('invalid', 'two-targets.json')), false, 'a request is about one message or one name, never both');
assert.equal(V(fixture('invalid', 'empty-email.json')), false, 'an empty address is not an address');
assert.equal(V(fixture('invalid', 'empty-profile-url.json')), false, 'an empty profile link is not a link');
assert.equal(V(fixture('invalid', 'empty-proof.json')), false, 'an empty proof is not a proof');
assert.equal(V(fixture('invalid', 'zero-ref.json')), false, 'no message has the id zero');
assert.equal(V(fixture('invalid', 'blank-name.json')), false, 'a name of spaces names nobody');
assert.equal(V(fixture('invalid', 'no-host-profile-url.json')), false, 'a link without a host is not a link');
assert.equal(V(fixture('invalid', 'two-contact-ways.json')), false, 'one way to reach the person is what the request asks for');

// what the request must say
assert.equal(V({ ref: 'c12345', reason: 'mine' }), true, 'the smallest request: what and why');
assert.equal(V({ ref: 'c12345' }), false, 'a request says why');
assert.equal(V({ reason: 'mine' }), false, 'a request says what it is about');
assert.equal(V({ ref: 'c12345', person: 'RobotStreamer', reason: 'mine' }), false, 'one target, never two');
assert.equal(V({ ref: '', reason: 'mine' }), false, 'a ref is never empty');
assert.equal(V({ person: '', reason: 'mine' }), false, 'a name is never empty');

// a message is named by its archive ref, a person by the name the archive shows
assert.equal(V({ ref: 'r7', reason: 'mine' }), true, 'a room message ref');
assert.equal(V({ ref: 'l9', reason: 'mine' }), true, 'a relay log ref');
assert.equal(V({ ref: 'C12345', reason: 'mine' }), true, 'Chat accepts the ref in either case');
assert.equal(V({ ref: 'x12', reason: 'mine' }), false, 'not an archive ref');
assert.equal(V({ ref: 'c12345678901234567', reason: 'mine' }), false, 'a ref is not endless');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine' }), true, 'a name is a name');

// the name the archive shows has to say something
assert.equal(V({ person: '   ', reason: 'mine' }), false, 'a name of spaces is not a name');
assert.equal(V({ person: '\t', reason: 'mine' }), false, 'a name of tabs is not a name');
assert.equal(V({ person: '  RobotStreamer  ', reason: 'mine' }), true, 'a name with spaces around it is the name it carries');

// the id a ref names is a message that can exist
assert.equal(V({ ref: 'c0', reason: 'mine' }), false, 'no message has the id zero');
assert.equal(V({ ref: 'c00', reason: 'mine' }), false, 'zero with padding is still zero');
assert.equal(V({ ref: 'r0', reason: 'mine' }), false, 'no room message has the id zero');
assert.equal(V({ ref: 'l0', reason: 'mine' }), false, 'no relay log message has the id zero');
assert.equal(V({ ref: 'c007', reason: 'mine' }), true, 'a positive id with padding is the id it names');
assert.equal(V({ ref: 'C7', reason: 'mine' }), true, 'the same id in capitals');
assert.equal(V({ ref: 'c0000000000000007', reason: 'mine' }), true, 'sixteen digits is the most a ref may carry');
assert.equal(V({ ref: 'c00000000000000007', reason: 'mine' }), false, 'one digit more than a ref may carry');
assert.equal(V({ ref: 'c9007199254740993', reason: 'mine' }), false, 'an id beyond the integers a number holds exactly is not a message');
assert.equal(V({ ref: 'c9007199254740991', reason: 'mine' }), true, 'the biggest id a number holds exactly is a message');
assert.equal(V({ ref: 'c9007199254740990', reason: 'mine' }), true, 'and the one before it');
assert.equal(V({ ref: 'c9999999999999999', reason: 'mine' }), false, 'a bigger id is not a message either');
assert.equal(V({ ref: 'c123456789012345', reason: 'mine' }), true, 'fifteen digits is a message');
assert.equal(V({ ref: 'c1234567890123456', reason: 'mine' }), true, 'an in-range sixteen-digit id is a message');
assert.equal(V({ ref: ' c7 ', reason: 'mine' }), true, 'the spaces around a ref are the ones Chat trims');

// why it should come down: the four the plan names, under the words Chat uses
for (const reason of ['mine', 'about_me', 'private', 'illegal']) {
    assert.equal(V({ ref: 'c12345', reason }), true, 'the reason ' + reason);
}
assert.equal(V({ ref: 'c12345', reason: 'because' }), false, 'a reason that is not one of the four');
assert.equal(V({ ref: 'c12345', reason: 'private_information' }), false, 'the reason is the word Chat accepts');

// the words, if there are any
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'It names my address.' }), true, 'a note is allowed');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(500) }), true, 'Chat keeps five hundred characters of note');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(501) }), false, 'one character more than Chat keeps');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(500) + '  ' }), true, 'a note padded behind is still the five hundred it says');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: '  ' + 'x'.repeat(500) }), true, 'a note padded in front is still the five hundred it says');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(501) + ' ' }), false, 'five hundred and one is five hundred and one');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: '\u{1F44D}'.repeat(250) }), true, 'Chat counts two characters for an emoji, and this is five hundred');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: '\u{1F44D}'.repeat(251) }), false, 'Chat counts two characters for an emoji, and this is more than five hundred');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(100) + ' '.repeat(50) + 'y'.repeat(100) }), true, 'the gaps inside a note are characters too, and this one still fits');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(100) + ' '.repeat(1000) + 'y'.repeat(100) }), false, 'the gaps inside a note are characters too, and this one does not fit');

// how staff reach the person, when staff have to
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: {} }), false, 'a contact says something');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { proof: 'a code in my bio' } }), true, 'proof is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'https://twitch.tv/x' } }), true, 'a profile link is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'person@example.org' } }), true, 'an address is enough');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'not-an-address' } }), false, 'an address that is not one is refused');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'twitch.tv/x' } }), false, 'a profile link without a scheme is refused');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'person@example.org', proof: '' } }), false, 'an empty proof is refused even beside a good address');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { proof: '   ' } }), false, 'a proof of spaces is not a proof');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: '   ' } }), false, 'an address of spaces is not an address');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { email: 'person@example.org', proof: 'a code in my bio' } }), false, 'one way to reach the person is what the request asks for');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', platform: 'twitch' }), true, 'the platform a relayed name comes from');

// a profile link is a link with a host, in either case of the scheme
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'HTTPS://example.com/x' } }), true, 'a scheme in capitals is still http');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'HtTp://Example.com' } }), true, 'a scheme in mixed case is still http');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'http://example.com:8443/x' } }), true, 'a host with a port is a host');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'http://' } }), false, 'a link without a host is not a link');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'http://?x' } }), false, 'a link without a host is not a link');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'http://exa mple.com' } }), false, 'a host with a space in it is not a host');
assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: 'ftp://example.com' } }), false, 'a link on another scheme is not a link to a profile');

// nothing else about the person
assert.equal(V({ ref: 'c12345', reason: 'mine', account_id: 'usr_1' }), false, 'no account id');
assert.equal(V({ ref: 'c12345', reason: 'mine', ip: '203.0.113.7' }), false, 'no address of the machine');
assert.equal(V({ ref: 'c12345', reason: 'mine', subject: 'usr_1' }), false, 'the request names nobody');
assert.equal(V({ ref: 'c12345', reason: 'mine', contact: { email: 'person@example.org', token: 'x' } }), false, 'a contact carries nothing else');

// the published schema on its own: a client that reads the bundle and validates with it must
// refuse the same ids the library does
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');
const bundle = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8'));
const published = bundle.contracts['chat.archive-removal-request'].schema;
const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
addFormats(ajv);
const raw = ajv.compile(published);
assert.equal(raw({ ref: 'c9007199254740991', reason: 'mine' }), true, 'the published schema takes the biggest id a number holds exactly');
assert.equal(raw({ ref: 'c9007199254740990', reason: 'mine' }), true, 'and the one before it');
assert.equal(raw({ ref: 'c9007199254740993', reason: 'mine' }), false, 'and refuses the one past it');
assert.equal(raw({ ref: 'c9999999999999999', reason: 'mine' }), false, 'and a bigger id');
assert.equal(raw({ ref: 'c123456789012345', reason: 'mine' }), true, 'fifteen digits is a message');
assert.equal(raw({ ref: 'c1234567890123456', reason: 'mine' }), true, 'an in-range sixteen-digit id is a message');
assert.equal(raw({ ref: 'c0', reason: 'mine' }), false, 'zero is not a message');
assert.equal(raw({ ref: 'c007', reason: 'mine' }), true, 'a positive id with padding is the id it names');
assert.equal(raw({ ref: 'c00000000000000007', reason: 'mine' }), false, 'one digit more than a ref may carry');
assert.equal(raw({ ref: ' c7 ', reason: 'mine' }), true, 'the spaces around a ref are the ones Chat trims');

// the client a service writes against says the same thing: the generated types are the contract in TypeScript
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('export type ChatArchiveRemovalRequest =');
assert.ok(start > 0, 'the generated client declares the request');
const end = dts.indexOf('\n/** ', start);
const type = dts.slice(start, end > 0 ? end : undefined);
assert.ok(/ref: string;/.test(type), 'the generated client asks for the ref of the message');
assert.ok(/person\?: never;/.test(type), 'the generated client refuses a request that names a message and a name');
assert.ok(/ref\?: never;/.test(type), 'the generated client refuses a request that names a message and a name');
assert.ok(/email: string;/.test(type), 'the generated client types the address a person gives');
assert.ok(/profile_url\?: never;/.test(type), 'the generated client gives one way to reach the person');
assert.ok(!type.includes('[k: string]: unknown'), 'the generated client takes nothing it did not ask for');

// Review fixes: safe range ends (a 16-digit id up to MAX_SAFE_INTEGER is a message), safe note pattern
// timing on padded/oversized input, and strict profile URL hosts/ports.
for (const [ref, ok] of [
    ['c1000000000000000', true], ['c9007199254740989', true], ['c9007199254740991', true],
    ['c9007199254740992', false], ['c0000000000000001', true], ['c00000000000000001', false],
]) {
    assert.equal(V({ ref, reason: 'mine' }), ok, `ref boundary ${ref}`);
    assert.equal(raw({ ref, reason: 'mine' }), ok, `published schema ref boundary ${ref}`);
}
// The note is capped at 500 trimmed characters; padded oversized input must fail linearly
// (50k spaces + 501 chars used to backtrack for seconds in the regex before Ajv's schema pass).
const hugeNote = ' '.repeat(50000) + 'x'.repeat(501);
let startAt = Date.now();
assert.equal(V({ ref: 'c12345', reason: 'mine', note: hugeNote }), false, 'oversized padded note is refused (library)');
assert.ok(Date.now() - startAt < 500, `padded note library validation stays bounded (${Date.now() - startAt} ms)`);
startAt = Date.now();
assert.equal(raw({ ref: 'c12345', reason: 'mine', note: hugeNote }), false, 'oversized padded note is refused (published schema)');
assert.ok(Date.now() - startAt < 500, `padded note published-schema validation stays bounded (${Date.now() - startAt} ms)`);
// A padded note that passes maxLength but fails the trimmed 500-character check is also linear.
const paddedOverLimit = ' '.repeat(3500) + 'x'.repeat(501);
startAt = Date.now();
assert.equal(V({ ref: 'c12345', reason: 'mine', note: paddedOverLimit }), false, 'padded note whose trimmed part exceeds 500 is refused');
assert.ok(Date.now() - startAt < 500, `trimmed-limit validation stays bounded (${Date.now() - startAt} ms)`);
assert.equal(V({ ref: 'c12345', reason: 'mine', note: ' '.repeat(3500) + 'x'.repeat(500) }), true, 'a 500-character note with large padding still fits');
assert.equal(V({ ref: 'c12345', reason: 'mine', note: ' '.repeat(4096) + 'x' }), false, 'raw note longer than the 4096-character field cap is refused');
assert.equal(raw({ ref: 'c12345', reason: 'mine', note: ' '.repeat(4096) + 'x' }), false, 'published schema refuses a note over the raw field cap');
assert.equal(raw({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(500) }), true, 'published schema accepts a 500-character note');
assert.equal(raw({ ref: 'c12345', reason: 'mine', note: 'x'.repeat(501) }), false, 'published schema refuses a 501-character note');

// The note counts the way Chat counts it (OpenVibe.Chat server/archive/removal.js, cleanNote): the null
// bytes out, the edges trimmed, at most 500 UTF-16 units. JSON Schema counts code points, so the published
// pattern has to weigh a character beyond U+FFFF as two; a client reading the bundle must tell the requester
// the same thing Chat will.
const chatKeeps = (note) => note.replace(/\u0000/g, '').trim().length <= 500;
const THUMB = '\u{1F44D}';
for (const [note, ok, what] of [
    [THUMB.repeat(250), true, '250 emoji are the five hundred characters Chat keeps'],
    [THUMB.repeat(251), false, '251 emoji are 502 characters to Chat'],
    ['  ' + THUMB.repeat(250) + '\n ', true, '250 emoji padded on both sides'],
    ['  ' + THUMB.repeat(251) + '  ', false, '251 emoji padded on both sides'],
    ['x' + THUMB.repeat(249) + 'x', true, 'a plain character on each side of 249 emoji is five hundred'],
    ['x' + THUMB.repeat(249) + 'xx', false, 'and one more is five hundred and one'],
    [THUMB.repeat(248) + 'x yz', true, 'emoji, then plain characters and a gap: five hundred'],
    [THUMB.repeat(249) + 'xyz', false, 'emoji, then one plain character too many'],
    ['x ' + THUMB + ' '.repeat(496), true, 'an emoji between plain characters counts two'],
    ['x' + THUMB.repeat(124) + 'x' + THUMB.repeat(125), true, 'a plain character between emoji runs: five hundred'],
    ['x' + THUMB.repeat(124) + 'x' + THUMB.repeat(125) + 'x', false, 'a plain character between emoji runs: five hundred and one'],
    ['\u{10FFFF}'.repeat(250), true, 'the last code point is two characters too'],
    ['\u{10000}'.repeat(251), false, 'and so is the first one beyond U+FFFF'],
    ['\uD800'.repeat(500), true, 'a lone surrogate is one character'],
    ['\uD800'.repeat(501), false, 'and 501 of them are too many'],
    ['x'.repeat(500) + '\u0000', true, 'Chat takes the null bytes out before it counts'],
    ['\u0000 ' + 'x'.repeat(500) + ' \u0000', true, 'and trims what the null bytes hid'],
    ['x'.repeat(250) + '\u0000'.repeat(100) + 'x'.repeat(250), true, 'a null byte inside counts nothing'],
    ['\u0000\u0000', true, 'a note of null bytes is no note'],
    [' '.repeat(3700) + THUMB.repeat(250), true, 'a padded note of 250 emoji is under the raw cap in code points, for both validators'],
]) {
    assert.equal(chatKeeps(note), ok, `Chat's rule: ${what}`);
    assert.equal(V({ ref: 'c12345', reason: 'mine', note }), ok, `library: ${what}`);
    assert.equal(raw({ ref: 'c12345', reason: 'mine', note }), ok, `published schema: ${what}`);
}
// A seeded walk over notes near the limit, mixing plain, wide, null and space characters: the library and
// the published schema say what Chat says for every one.
{
    const pieces = ['x', 'y', ' ', '\t', '\n', '\u00A0', '\uFEFF', '\u00E9', THUMB, '\u{10FFFF}', '\u0000', '\uD800', '\uDC00'];
    let seed = 20261222;
    const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    for (let i = 0; i < 3000; i++) {
        const favourite = pieces[Math.floor(rnd() * pieces.length)];
        const target = 440 + Math.floor(rnd() * 140);
        let note = '';
        while (note.length < target) note += rnd() < 0.5 ? favourite : pieces[Math.floor(rnd() * pieces.length)];
        if (rnd() < 0.3) note = ' '.repeat(Math.floor(rnd() * 50)) + note + '\u0000 '.repeat(Math.floor(rnd() * 20));
        const ok = chatKeeps(note);
        assert.equal(V({ ref: 'c12345', reason: 'mine', note }), ok, `library agrees with Chat on ${JSON.stringify(note)}`);
        assert.equal(raw({ ref: 'c12345', reason: 'mine', note }), ok, `published schema agrees with Chat on ${JSON.stringify(note)}`);
    }
}
// The weighted pattern stays linear on the largest notes the raw cap lets through.
for (const note of [THUMB.repeat(4000), (THUMB + 'x').repeat(1300), ' \u0000'.repeat(1500) + 'x\u0000'.repeat(501), ' '.repeat(3500) + (THUMB + 'x').repeat(190)]) {
    startAt = Date.now();
    assert.equal(raw({ ref: 'c12345', reason: 'mine', note }), false, 'an oversized wide note is refused (published schema)');
    assert.ok(Date.now() - startAt < 500, `the weighted note pattern stays bounded (${Date.now() - startAt} ms)`);
}
for (const bad of [
    'http://exa_mple.com',
    'http://bad-.com',
    'http://example..com',
    'http://example.com:123456',
    'http://example.com:abc',
    'https://twitch.tv@evil.example',
    'https://[:::]',
    'https://999.999.999.999',
    'http://example.com:0',
    'http://localhost',
    'https://example.com:65536',
    'https://[::1]:0/x',
]) {
    assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: bad } }), false, `bad profile URL refused: ${bad}`);
    assert.equal(raw({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: bad } }), false, `published schema refuses bad profile URL: ${bad}`);
}
for (const good of ['https://example.com/x', 'http://example.com:8443/x', 'https://twitch.tv/someone', 'https://[::1]:8080/x', 'https://[2001:db8::1]:443/x', 'http://127.0.0.1:8080/x']) {
    assert.equal(V({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: good } }), true, `good profile URL accepted: ${good}`);
    assert.equal(raw({ person: 'RobotStreamer', reason: 'mine', contact: { profile_url: good } }), true, `published schema accepts good profile URL: ${good}`);
}
console.log('chat archive removal request: all checks passed');
