'use strict';
// A chat line can say it was paid, and how much (openre.chat.message / openre.chat-feed-event 1.2.0): a Rumble rant,
// a YouTube Super Chat or Super Sticker, Twitch Bits, a tip; gifted subscriptions; how many months a member. All three
// are optional, so an earlier line and an earlier reader keep working. Bits are never turned into money.
const assert = require('node:assert/strict');
const contracts = require('..');

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const valid = (ref, value, msg) => { const r = contracts.validate(ref, value); assert.equal(r.valid, true, `${msg}: ${JSON.stringify(r.errors)}`); checks++; };
const invalid = (ref, value, msg) => { assert.equal(contracts.validate(ref, value).valid, false, msg); checks++; };
const entry = (id) => contracts.catalog.find((c) => c.id === id);
const U = '01JAB2C3D4E5F6G7H8J9K0MNPQ';

const line = { session_id: `ses_${U}`, stream_id: `std_${U}`, destination_id: `dst_${U}`, platform: 'rumble', room: 'live-stream-api', id: 'r-1', text: 'Rant $5.00: hi',
    writer: { id: null, login: 'a', name: 'A', color: null, picture: null, owner: false, badges: [{ id: 'rant', version: '500' }] }, emotes: [], reply_to: null, born_at: '2027-01-01T20:00:00.000Z', echo: false };
const { echo: _echo, ...fed } = line;
const FIELDS = ['paid', 'gift', 'member_months'];

for (const id of ['openre.chat.message', 'openre.chat-feed-event']) eq([entry(id).version, entry(id).compatibility], ['1.2.0', 'backward'], `${id}: a widening, 1.2.0`);
const message = contracts.schema('openre.chat.message@1');
for (const k of FIELDS) ok(message.properties[k] && !message.required.includes(k), `${k} is optional`);
eq(contracts.schema('openre.chat-feed-event@1').anyOf[0].properties.paid, message.properties.paid, 'the SSE line has the same paid');
valid('openre.chat.message@1', line, 'a line without paid still validates');
valid('openre.chat-feed-event@1', fed, 'and so does its SSE line');

const rant = { kind: 'rant', amount_minor: 500, currency: 'USD' };
for (const ref of ['openre.chat.message@1', 'openre.chat-feed-event@1']) {
    const l = ref === 'openre.chat.message@1' ? line : fed;
    valid(ref, { ...l, paid: rant }, `${ref}: a $5.00 rant`);
    valid(ref, { ...l, platform: 'twitch', paid: { kind: 'bits', bits: 100, tier: 2 } }, `${ref}: 100 bits`);
    invalid(ref, { ...l, paid: { ...rant, amount_minor: 5.5 } }, `${ref}: an amount is whole minor units`);
}

// Money: an amount in minor units and its ISO 4217 currency, both or the line has no paid.
for (const kind of ['rant', 'super_chat', 'super_sticker', 'tip']) {
    valid('openre.chat.message@1', { ...line, paid: { ...rant, kind } }, `${kind} with an amount and a currency`);
    invalid('openre.chat.message@1', { ...line, paid: { kind, amount_minor: 500 } }, `${kind}: never without its currency`);
    invalid('openre.chat.message@1', { ...line, paid: { kind, currency: 'USD' } }, `${kind}: never without its amount`);
    invalid('openre.chat.message@1', { ...line, paid: { ...rant, kind, bits: 100 } }, `${kind}: no bits`);
}
valid('openre.chat.message@1', { ...line, paid: { kind: 'super_chat', amount_minor: 1000, currency: 'JPY', tier: 3 } }, 'yen have no minor unit: 1000 is ¥1,000');
for (const currency of ['usd', 'US', 'USDT', '$', 'US$']) invalid('openre.chat.message@1', { ...line, paid: { ...rant, currency } }, `${currency} is no ISO 4217 code`);
for (const amount_minor of [0, -500, Number.MAX_SAFE_INTEGER + 1]) invalid('openre.chat.message@1', { ...line, paid: { ...rant, amount_minor } }, `${amount_minor} is no amount`);
invalid('openre.chat.message@1', { ...line, paid: { ...rant, amount_minor: '500' } }, 'an amount is a number, never a display string');

// Bits: counted in bits, never a made-up amount of money.
invalid('openre.chat.message@1', { ...line, paid: { kind: 'bits', bits: 100, amount_minor: 140, currency: 'USD' } }, 'bits never carry a money amount');
invalid('openre.chat.message@1', { ...line, paid: { kind: 'bits', bits: 100, currency: 'USD' } }, 'nor a currency');
invalid('openre.chat.message@1', { ...line, paid: { kind: 'bits' } }, 'bits say how many');
invalid('openre.chat.message@1', { ...line, paid: { kind: 'bits', bits: 0 } }, 'at least one');

for (const tier of [1, 5]) valid('openre.chat.message@1', { ...line, paid: { ...rant, tier } }, `tier ${tier}`);
for (const tier of [0, 6, 2.5]) invalid('openre.chat.message@1', { ...line, paid: { ...rant, tier } }, `no tier ${tier}`);
invalid('openre.chat.message@1', { ...line, paid: { ...rant, kind: 'donation' } }, 'rant, super_chat, super_sticker, bits or tip');
invalid('openre.chat.message@1', { ...line, paid: { ...rant, display: '$5.00' } }, 'nothing else in paid');
ok(/never took, holds or passes on this money/.test(message.properties.paid.description), 'paid says OpenVibe holds none of it');

// Gifted subscriptions: how many, never to whom; months a member.
valid('openre.chat.message@1', { ...line, platform: 'twitch', gift: { count: 5, tier: 1 } }, 'five tier 1 gift subs');
valid('openre.chat.message@1', { ...line, platform: 'kick', gift: { count: 3 } }, 'three Kick gifted subs, no tier');
invalid('openre.chat.message@1', { ...line, gift: { count: 0 } }, 'a gift is at least one');
invalid('openre.chat.message@1', { ...line, gift: {} }, 'a gift says how many');
invalid('openre.chat.message@1', { ...line, gift: { count: 2, to: ['b', 'c'] } }, 'never to whom');
valid('openre.chat.message@1', { ...line, member_months: 1 }, 'a new member');
valid('openre.chat.message@1', { ...line, member_months: 12, paid: rant }, 'a member who also paid');
for (const m of [0, 1.5, '3']) invalid('openre.chat.message@1', { ...line, member_months: m }, `${JSON.stringify(m)} is no month count`);

console.log(`openre-paid-lines: ${checks} checks`);
