'use strict';
// The ai.activity area (plan-ai-activity-1217), in two halves.
// The capability (the follow-up): network.ai_activity.read is the dedicated first-party capability for the
// current AI activity and lender consent check. It is separate from network.consent.read so legacy content
// and likeness grants cannot read private settings; only approved producers receive it.
// The producers: a service may publish an event type outside its own namespace only if its own manifest
// declares it (OpenVibe.Events reads these manifests to build the prefixes a source may publish under, and
// refuses anything else with events.type_not_allowed), so every service that emits the shared rollup feed
// ai.activity has to declare it. Codes emits it for its finished, publicly shared coding tasks.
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
assert.ok(codes.eventsProduced.includes('codes.task.succeeded') && codes.eventsProduced.includes('codes.task.failed'),
    'the Codes manifest still produces its own codes.task.* events');
const activity = contracts.catalog.find(c => c.id === 'ai.activity');
assert.ok(activity, 'the ai.activity payload contract is in the catalog');
assert.strictEqual(activity.owner, 'ai', 'the shared rollup feed is owned by AI');
assert.ok(contracts.services.get('ai').eventsProduced.includes('ai.activity'), 'the owner AI produces ai.activity');
// The payload Codes publishes fits the registered contract: a coding task is work, on the codes site.
const payload = { kind: 'coding_task', site: 'codes', at: '2026-12-20T11:17:00.000Z', counts: { actions: 1, minutes: 17 }, actor: null };
assert.strictEqual(contracts.validate('ai.activity@1', payload).valid, true, 'the payload Codes publishes fits ai.activity@1');

console.log('ai-activity-capability: network.ai_activity.read registered as an active first-party Network capability');
console.log('ai-activity-capability: Codes declares itself a producer of the shared ai.activity rollup feed');
