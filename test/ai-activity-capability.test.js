'use strict';
// network.ai_activity.read (plan-ai-activity-1217 follow-up): the dedicated first-party capability for the
// current AI activity and lender consent check. It is separate from network.consent.read so legacy content
// and likeness grants cannot read private settings; only approved producers receive it.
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
console.log('ai-activity-capability: network.ai_activity.read registered as an active first-party Network capability');
