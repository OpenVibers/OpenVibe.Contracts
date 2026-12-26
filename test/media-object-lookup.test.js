'use strict';

// Plan 227 (Keep trip diaries private and media-aware): the owner lookup a service calls before it shows a person's
// Media photo or clip anywhere else, and the event that takes the item off as soon as Media withdraws it.
const assert = require('node:assert/strict');
const c = require('..');

const fixture = (id, name) => require(`../fixtures/${id}/valid/${name}.json`);
const valid = (id, value) => c.validate(`${id}@1`, value).valid;

// ── The capability: internal, cross-tenant, typed both ways ──
const cap = c.capabilities.get('media.object.lookup');
assert.ok(cap, 'media.object.lookup is a known capability (an unknown id is refused, so it ships before Media)');
assert.equal(cap.owner, 'media');
assert.equal(cap.visibility, 'internal', 'service-to-service only, never an app or a person');
assert.deepEqual(cap.resourceConstraints, [], 'items of any tenant: a traveler\'s clip lives in live, a photo elsewhere');
assert.deepEqual(cap.implementedBy, ['POST /internal/objects/lookup']);
assert.equal(cap.inputSchema, 'media.object-lookup-request@1');
assert.equal(cap.outputSchema, 'media.object-lookup-result@1');
assert.ok(c.services.get('media').capabilities.includes('media.object.lookup'), 'the media manifest lists it');
assert.ok(c.capabilities.check({ cap: ['media.object.lookup'] }, 'media.object.lookup').allowed);
assert.ok(!c.capabilities.check({ cap: ['media.object.read'] }, 'media.object.lookup').allowed, 'reading one namespace never opens the lookup');

// ── The request ──
const request = fixture('media.object-lookup-request', 'photo-and-clip');
assert.ok(valid('media.object-lookup-request', request));
const ref = (i) => ({ kind: 'clip', id: String(i) });
assert.ok(valid('media.object-lookup-request', { refs: Array.from({ length: 100 }, (_, i) => ref(i)) }));
assert.ok(!valid('media.object-lookup-request', { refs: Array.from({ length: 101 }, (_, i) => ref(i)) }), 'at most 100 refs a call');
assert.ok(!valid('media.object-lookup-request', { refs: [{ kind: 'clip', id: '../1' }] }));
assert.ok(!valid('media.object-lookup-request', { refs: [{ kind: 'clip', id: '1' }], subject: 'usr_01JF2KXN7Q8M4T5V6W7X8Y9Z0B' }), 'nothing but refs');
assert.ok(valid('media.object-lookup-request', { refs: [{ kind: 'photo', id: 'not-a-media-id' }] }), 'a malformed id is answered found false, not refused');

// ── The answer: found only for an open item with a person as owner; everything else is exactly missing ──
const result = fixture('media.object-lookup-result', 'owned-and-missing');
assert.ok(valid('media.object-lookup-result', result));
const [photo, clip] = result.items;
for (const audience of ['private', 'people', 'unlisted']) {
    assert.ok(!valid('media.object-lookup-result', { items: [{ ...photo, audience }] }), `a ${audience} item is never found`);
}
for (const extra of ['owner_subject', 'audience', 'type', 'reason']) {
    assert.ok(!valid('media.object-lookup-result', { items: [{ kind: 'clip', id: '9', found: false, [extra]: 'x' }] }), `found false says nothing more (${extra})`);
}
assert.ok(!valid('media.object-lookup-result', { items: [{ ...photo, owner_subject: 'svc:live' }] }), 'only a Network person owns a found item');
assert.ok(!valid('media.object-lookup-result', { items: [{ ...clip, type: 'photo' }] }), 'type is the kind asked');
assert.ok(!valid('media.object-lookup-result', { items: [{ ...photo, title: 'Lisbon' }] }), 'no title or other metadata');
const { owner_subject: _owner, ...ownerless } = photo;
assert.ok(!valid('media.object-lookup-result', { items: [ownerless] }));

// Every valid answer is one OpenVibe.Tours' diary client (server/diary-media.js, Tours #381) reads as complete:
// found is a boolean, and a found item has a photo/clip type, a usr_ owner and an audience it knows.
const TOURS_SUBJECT = /^usr_[0-9A-HJKMNP-TV-Z]{26}$/;
for (const it of result.items) {
    assert.ok(['photo', 'clip'].includes(it.kind) && typeof it.id === 'string' && typeof it.found === 'boolean');
    if (it.found) assert.ok(['photo', 'clip'].includes(it.type) && TOURS_SUBJECT.test(it.owner_subject) && ['public', 'link'].includes(it.audience));
}

// ── media.object.withdrawn: which item, why and when; never who owns it ──
const withdrawn = c.schema('media.object.withdrawn');
assert.equal(c.resolve('media.object.withdrawn@1').owner, 'media');
assert.ok(c.services.get('media').eventsProduced.includes('media.object.withdrawn'), 'the media manifest lists the event');
assert.equal(withdrawn.additionalProperties, false);
assert.deepEqual([...withdrawn.required].sort(), Object.keys(withdrawn.properties).sort(), 'every field always present');
for (const leak of ['owner_subject', 'owner_user_id', 'owner_app', 'title', 'metadata', 'members', 'audience', 'storage_key', 'size_bytes']) {
    assert.ok(!(leak in withdrawn.properties), `withdrawn never carries ${leak}`);
}
assert.deepEqual(withdrawn.properties.ref.properties.kind.enum, c.schema('media.object-lookup-request').properties.refs.items.properties.kind.enum,
    'the event names an item exactly as the lookup does');
for (const name of ['clip-made-private', 'photo-deleted']) assert.ok(valid('media.object.withdrawn', fixture('media.object.withdrawn', name)));
const gone = fixture('media.object.withdrawn', 'clip-made-private');
for (const reason of ['deleted', 'narrowed', 'hidden']) assert.ok(valid('media.object.withdrawn', { ...gone, reason }));
assert.ok(!valid('media.object.withdrawn', { ...gone, ref: { kind: 'vod', id: '1' } }));
assert.ok(!valid('media.object.withdrawn', { ...gone, withdrawn_at: 'yesterday' }));

console.log('media-object-lookup: ok');
