'use strict';
// The ai.activity area (plan-ai-activity-1217), in two halves.
// The capability (the follow-up): network.ai_activity.read is the dedicated first-party capability for the
// current AI activity and lender consent check. It is separate from network.consent.read so legacy content
// and likeness grants cannot read private settings; only approved producers receive it.
// The producers: a service may publish an event type outside its own namespace only if its own manifest
// declares it. OpenVibe.Events reads these manifests to build what a source may publish: its own namespace as a
// prefix, and a type declared outside it as that exact type (never as a prefix of its own); anything else is
// refused with events.type_not_allowed. So every service that emits the shared rollup feed ai.activity has to
// declare it. Codes emits it for its finished, publicly shared coding tasks.
const assert = require('assert');
const contracts = require('..');

const cap = contracts.capabilities.get('network.ai_activity.read');
assert.ok(cap, 'network.ai_activity.read is registered in the Contracts catalog');
assert.strictEqual(cap.owner, 'network');
assert.strictEqual(cap.status, 'active');
assert.strictEqual(cap.visibility, 'first-party');
assert.deepStrictEqual(cap.permissions, ['network:read']);
assert.deepStrictEqual(cap.resourceConstraints, ['none']);
assert.strictEqual(cap.quotaClass, 'identity-read');
assert.deepStrictEqual(cap.events, []);
assert.deepStrictEqual(cap.implementedBy, ['POST /internal/consent/ai-activity/check']);
assert.ok(cap.description.includes('legacy network.consent.read grants do not authorize this private settings check'),
    'the manifest states that the legacy consent grant does not carry over');
assert.ok(contracts.services.get('network').capabilities.includes('network.ai_activity.read'),
    'the Network service manifest lists network.ai_activity.read');
assert.strictEqual(contracts.capabilities.check({ cap: ['network.ai_activity.read'] }, 'network.ai_activity.read').allowed, true,
    'a token carrying the dedicated grant passes the capability check');
assert.strictEqual(contracts.capabilities.check({ cap: ['network.consent.read'] }, 'network.ai_activity.read').allowed, false,
    'the legacy content/likeness consent grant does not allow the AI activity check');
assert.strictEqual(contracts.capabilities.check({ cap: ['network:*'] }, 'network.ai_activity.read').allowed, false,
    'there is no wildcard grant piggyback for the private settings check');
// The producers of the shared rollup feed declare it in their own manifest (plan-ai-activity-1217). Codes
// counts a finished, publicly shared coding task as public work, so its manifest must list ai.activity: an
// event a producer publishes without declaring is invisible to the contract and to every catalog check.
const codes = contracts.services.get('codes');
assert.ok(codes, 'the Codes service manifest is registered');
assert.ok(codes.eventsProduced.includes('ai.activity'), 'the Codes manifest lists ai.activity in eventsProduced');
const hub = contracts.services.get('media-hub');
assert.ok(hub.eventsProduced.includes('ai.activity'), 'the MediaHub manifest lists ai.activity in eventsProduced');
assert.ok(codes.eventsProduced.includes('codes.task.succeeded') && codes.eventsProduced.includes('codes.task.failed'),
    'the Codes manifest still produces its own codes.task.* events');
const activity = contracts.catalog.find(c => c.id === 'ai.activity');
assert.ok(activity, 'the ai.activity payload contract is in the catalog');
assert.strictEqual(activity.owner, 'ai', 'the shared rollup feed is owned by AI');
assert.ok(contracts.services.get('ai').eventsProduced.includes('ai.activity'), 'the owner AI produces ai.activity');
// The payload Codes publishes fits the registered contract: a coding task is work, on the codes site.
const payload = { kind: 'coding_task', site: 'codes', at: '2026-12-20T11:17:00.000Z', counts: { actions: 1, minutes: 17 }, actor: null };
assert.strictEqual(contracts.validate('ai.activity@1', payload).valid, true, 'the payload Codes publishes fits ai.activity@1');
// The effective policy the publisher holds (OpenVibe.Events #530): the payload must fit ai.activity@1, so the
// contract itself refuses every shape the feed promises never to carry - a kind or a site outside the vocabulary, a
// time that is not rounded down to the minute, a count of no work, free-form metadata, and a person named without
// the explicit switch (lending needs both switches).
const fits = (patch) => contracts.validate('ai.activity@1', { ...payload, ...patch }).valid;
const person = 'usr_01JAB2C3D4E5F6G7H8J9K0MNPQ';
assert.strictEqual(fits({}), true, 'the payload Codes publishes fits the contract');
assert.strictEqual(fits({ kind: 'other' }), false, 'a kind outside the vocabulary does not fit');
assert.strictEqual(fits({ site: 'elsewhere' }), false, 'a site outside the vocabulary does not fit');
assert.strictEqual(fits({ at: '2026-12-20T11:17:30.000Z' }), false, 'a time that is not rounded down to the minute does not fit');
assert.strictEqual(fits({ counts: { actions: 0 } }), false, 'a count of no work does not fit');
assert.strictEqual(fits({ counts: { actions: 1, minutes: -1 } }), false, 'a negative count does not fit');
assert.strictEqual(fits({ prompt: 'the prompt' }), false, 'free-form metadata does not fit');
assert.strictEqual(fits({ actor: { subject_id: person } }), false, 'a person named without the consent switch does not fit');
// The vocabulary allows a consenting subject. The publisher is stricter: OpenVibe.Events #523 refuses a named actor
// at publish, so the consent naming never rides into the feed.
assert.strictEqual(fits({ actor: { subject_id: person, show_my_ai_activity: true } }), true, 'a consenting person fits the contract');
assert.strictEqual(fits({ kind: 'lending', actor: { subject_id: person, show_my_ai_activity: true } }), false, 'lending without the second switch does not fit');
assert.strictEqual(fits({ kind: 'lending', actor: { subject_id: person, show_my_ai_activity: true, show_me_as_lender: true } }), true, 'lending with both switches fits');

console.log('ai-activity-capability: network.ai_activity.read registered as an active first-party Network capability');
console.log('ai-activity-capability: Codes declares itself a producer of the shared ai.activity rollup feed');
