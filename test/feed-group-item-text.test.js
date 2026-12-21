'use strict';
const assert = require('node:assert/strict');
const { validate } = require('..');
const legacy = require('../fixtures/feed.item/valid/deal-group-prices.json');
const example = require('../fixtures/feed.item/valid/coupon-group-terms.json');
const ref = 'feed.item@1';

function check(value, valid, label, path) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (path) assert.ok(result.errors.some(error => error.path === path), label);
}
function withText(text) {
    const item = structuredClone(example);
    item.group.items[0].text = text;
    return item;
}

check(legacy, true, 'existing grouped offer without text');
assert.ok(legacy.group.items.every(item => !Object.hasOwn(item, 'text')));
check(example, true, 'optional material terms on separate coupon offers');
const decoded = JSON.parse(JSON.stringify(example));
check(decoded, true, 'serialized public payload');
assert.deepEqual(decoded, example);
assert.deepEqual(decoded.group.items.map(item => item.text), [
    'New customers only; $25 minimum before tax.',
    'One per order; pickup at participating stores.',
    undefined,
]);
assert.equal(decoded.text, 'Three current offers.');

for (const text of ['', 'a'.repeat(279), 'a'.repeat(280), '✨'.repeat(280), '🛍'.repeat(280)]) {
    check(withText(text), true, 'at most 280 Unicode characters');
}
for (const text of ['a'.repeat(281), '🛍'.repeat(281), null, 7, true, [], {}]) {
    check(withText(text), false, 'overlong or nonstring text', '/group/items/0/text');
}

for (const [change, path] of [
    [group => { group.count = 1; }, '/group/count'],
    [group => { group.items = group.items.slice(0, 1); }, '/group/items'],
    [group => { delete group.items[0].title; }, '/group/items/0'],
    [group => { group.items[0].url = 'http://example.test/coupon'; }, '/group/items/0/url'],
    [group => { group.items[0].extra = true; }, '/group/items/0'],
    [group => { group.extra = true; }, '/group'],
]) {
    const item = structuredClone(example);
    change(item.group);
    check(item, false, 'existing group boundary still applies', path);
}

console.log('feed.item@1 grouped coupon terms: 21 validation cases passed');
