'use strict';
// network.account-export@1 services[].truncated: the person's page can tell a service that did not answer, a file
// cut at the service's row limit and a complete part apart, and exports built before the field stay valid.
const assert = require('node:assert/strict');
const { validate } = require('..');
const legacy = require('../fixtures/network.account-export/valid/partial.json');
const example = require('../fixtures/network.account-export/valid/three-states.json');
const ref = 'network.account-export@1';

function check(value, valid, label) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
}
function withService(service) {
    const body = structuredClone(example);
    body.services = [service];
    return body;
}

check(legacy, true, 'an export built before the field');
assert.ok(legacy.services.every((s) => !Object.hasOwn(s, 'truncated')));
check(example, true, 'missing, cut and complete services side by side');
const [cut, whole, missing] = example.services;
assert.deepEqual([cut.status, cut.truncated], ['received', ['rsvps.json']]);
assert.deepEqual([whole.status, whole.truncated], ['received', []]);
assert.equal(missing.status, 'missing');
assert.ok(!Object.hasOwn(missing, 'truncated'));

check(withService({ service: 'reviews', status: 'missing', truncated: [] }), false, 'a missing service cannot report cut files');
check(withService({ service: 'reviews', status: 'waiting', truncated: ['reviews.json'] }), false, 'a waiting service cannot report cut files');
check(withService({ service: 'events', status: 'received', files: 2, truncated: ['a.json', 'a.json'] }), false, 'each cut file is named once');
check(withService({ service: 'events', status: 'received', files: 2, truncated: ['x'.repeat(65)] }), false, 'a file name is at most 64 characters');
check(withService({ service: 'events', status: 'received', files: 2, truncated: 'rsvps.json' }), false, 'the cut files are a list');
check(withService({ service: 'events', status: 'received', files: 2, truncated: Array.from({ length: 65 }, (_, i) => `f${i}.json`) }), false, 'at most 64 cut files');
check(withService({ service: 'events', status: 'received', files: 2, cut: true }), false, 'no other new field');

// row-cut-size-omitted-coalesced-unreported: a service's truncated list names datasets it reported incomplete for any
// reason it has (Live: rows cut at 2000, a table left out at the 18 MB budget, a table carried inside other.json past
// 60 files), so a name is not a promise of a cut file in the archive; and an absent list is "nothing reported" (a
// current part may send none, which Network must not turn into []), never "the part is whole".
{
    const exportSchema = require('../contracts/network/account-export.v1.json');
    const partSchema = require('../contracts/network/account-export-part.v1.json');
    const field = exportSchema.properties.services.items.properties.truncated.description;
    const services = exportSchema.properties.services.description;
    const part = partSchema.properties.truncated.description;
    for (const [label, text] of [['export truncated', field], ['part truncated', part]]) {
        assert.match(text, /row limit/, `${label}: rows cut at the row limit`);
        assert.match(text, /left out at its size budget/, `${label}: a dataset left out at the size budget`);
        assert.match(text, /carried inside another file/, `${label}: a dataset carried inside another file`);
        assert.match(text, /not that a file of that name is in the/, `${label}: a name is a dataset, not a promised file`);
    }
    assert.match(field, /only when its part carried a truncated list/, 'the list is present only when the part carried one');
    assert.match(field, /the part carried no truncated list, or the export was built before this field/, 'absence is current-unreported or legacy');
    assert.match(field, /says neither that the part is whole nor that it is cut/, 'absence claims nothing');
    assert.match(field, /never written as an empty list/, 'absence is never coalesced into []');
    assert.match(field, /An empty list means the service sent the list and reported nothing incomplete/, '[] is an explicit report');
    assert.match(part, /leaving the list out reports nothing either way/, 'the part says what leaving the list out means');
    assert.doesNotMatch(services, /sent its whole part/, 'an empty list is a report, not proof the part is whole');
    assert.match(services, /without the list it reported nothing either way/, 'the services list tells absence from []');
    assert.doesNotMatch(field, /the files of its part that were cut/, 'the names are not files cut at the row limit only');

    const reported = require('../fixtures/network.account-export/valid/cut-omitted-coalesced-unreported.json');
    check(reported, true, 'a part reporting cut, left-out and coalesced datasets beside a current part that reports nothing');
    const [live, media] = reported.services;
    assert.equal(live.status, 'received');
    assert.ok(live.truncated.length > 0);
    assert.equal(media.status, 'received');
    assert.ok(!Object.hasOwn(media, 'truncated'), 'a current received service without a list keeps it absent');
    const liveParts = require('../fixtures/network.account-export-part/valid/live-cut-omitted-coalesced.json');
    const partResult = validate('network.account-export-part@1', liveParts);
    assert.equal(partResult.valid, true, JSON.stringify(partResult.errors));
    const fileNames = new Set(liveParts.files.map((f) => f.name));
    assert.ok(liveParts.truncated.some((name) => !fileNames.has(name)), 'a reported dataset need not be a file of the part');
    assert.deepEqual(live.truncated, liveParts.truncated, 'the export carries the list as the part sent it');
}

console.log('account-export-truncated: ok');
