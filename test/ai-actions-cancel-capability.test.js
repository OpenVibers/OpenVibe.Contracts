'use strict';
// plan new 26: cancelling an AI run from the Action Center. ai.actions.cancel is its own first-party capability, so
// OpenVibe.AI can guard POST /api/v1/actions/:id/cancel with it and Network can be granted it alone: the list grant
// (ai.actions.read) and the run grant (ai.run.create, which retry uses) never carry stop authority over a person's run.
const assert = require('assert');
const contracts = require('..');

const cap = contracts.capabilities.get('ai.actions.cancel');
assert.ok(cap, 'ai.actions.cancel is registered in the Contracts catalog');
assert.strictEqual(cap.owner, 'ai');
assert.strictEqual(cap.status, 'active');
assert.strictEqual(cap.visibility, 'first-party');
assert.deepStrictEqual(cap.permissions, ['ai:actions:cancel']);
assert.deepStrictEqual(cap.resourceConstraints, ['owner']);
assert.deepStrictEqual(cap.events, []);
assert.deepStrictEqual(cap.implementedBy, ['POST /api/v1/actions/:id/cancel']);
assert.strictEqual(cap.inputSchema, 'common.no-body@1');
assert.strictEqual(cap.outputSchema, 'ai.action-cancel-result@1');
assert.ok(cap.description.includes('X-OV-Subject') && cap.description.includes('on_behalf_of'),
    'the manifest says the person is named in X-OV-Subject and the run must have been made for them');
assert.ok(contracts.services.get('ai').capabilities.includes('ai.actions.cancel'), 'the AI service manifest lists ai.actions.cancel');

const allowed = (grants) => contracts.capabilities.check({ cap: grants }, 'ai.actions.cancel').allowed;
assert.strictEqual(allowed(['ai.actions.cancel']), true, 'the dedicated grant passes');
assert.strictEqual(allowed(['ai.actions.read']), false, 'the Action Center list grant does not cancel');
assert.strictEqual(allowed(['ai.run.create']), false, 'the run grant (retry, own-run cancel) does not cancel a person\'s run');
assert.strictEqual(allowed(['ai.run.read', 'ai.workflow.manage']), false, 'no other AI grant carries it');

// The answer: cancelled or already ended, with the item as it is now; nothing else.
const item = {
    service: 'ai', id: 'run_01JAB2C3D4E5F6G7H8J9K0MNPQ', kind: 'ai_run', title: 'Blog draft', bucket: 'failed', state: 'cancelled',
    created_at: '2026-12-22T09:00:00Z', updated_at: '2026-12-22T09:01:00Z',
    href: 'https://ai.openvibe.services/runs/run_01JAB2C3D4E5F6G7H8J9K0MNPQ', actions: ['open', 'retry'],
};
const fits = (body) => contracts.validate('ai.action-cancel-result@1', body).valid;
assert.strictEqual(fits({ outcome: 'cancelled', item }), true, 'a cancelled run fits');
assert.strictEqual(fits({ outcome: 'already_ended', item: { ...item, bucket: 'done', state: 'succeeded', actions: ['open'] } }), true, 'an ended run fits');
assert.strictEqual(fits({ outcome: 'unavailable', item }), false, 'an unavailable run is a problem, not an outcome');
assert.strictEqual(fits({ outcome: 'cancelled' }), false, 'the item is required');
assert.strictEqual(fits({ outcome: 'cancelled', item: { ...item, actions: ['stop'] } }), false, 'the item is a common.action-item@1');
assert.strictEqual(fits({ outcome: 'cancelled', item, run: {} }), false, 'no other fields ride along');

// The outcome and the item agree, so a run still working (and spending) is never reported to its person as stopped:
// a late or lost cancel that AI answers from a stale read must not pass as "cancelled" or "already ended".
const still = { ...item, bucket: 'running', state: 'running', actions: ['open'] };
assert.strictEqual(fits({ outcome: 'cancelled', item: still }), false, 'cancelled with a run still running is refused');
assert.strictEqual(fits({ outcome: 'cancelled', item: { ...still, state: 'queued' } }), false, 'cancelled with a run still queued is refused');
assert.strictEqual(fits({ outcome: 'cancelled', item: { ...item, bucket: 'done', state: 'succeeded', actions: ['open'] } }), false,
    'cancelled with a run that succeeded is refused: that is already_ended');
assert.strictEqual(fits({ outcome: 'already_ended', item: still }), false, 'already_ended with a run still running is refused');
assert.strictEqual(fits({ outcome: 'already_ended', item: { ...item, bucket: 'running', state: 'cancelled' } }), false,
    'already_ended in the running bucket is refused');
assert.strictEqual(fits({ outcome: 'already_ended', item: { ...item, bucket: 'failed', state: 'waiting' } }), false,
    'already_ended with a waiting state word is refused');
for (const [bucket, state] of [['done', 'succeeded'], ['done', 'cached'], ['failed', 'failed'], ['failed', 'cancelled']]) {
    assert.strictEqual(fits({ outcome: 'already_ended', item: { ...item, bucket, state } }), true, `already_ended with ${state} fits`);
}

console.log('ai-actions-cancel-capability: ai.actions.cancel is its own first-party AI capability, not carried by list or run grants');
