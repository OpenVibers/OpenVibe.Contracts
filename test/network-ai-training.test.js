'use strict';

// The AI training opt-out (plan card "Network AI training opt-out: one switch", 12-23): one account switch, "Use my
// public posts for AI training", on until the person turns it off. Network owns it; every other site learns it from
// network.ai_training.changed or asks network.ai_training.read, and keeps the newest answer by revision. Contracts
// ship first: Network validates every event it queues, and refuses a capability id Contracts does not know.
const assert = require('node:assert/strict');
const c = require('..');

const A = 'usr_01JAB2C3D4E5F6G7H8J9K0MNPQ';
const B = 'usr_01JF2KXN7Q8M4T5V6W7X8Y9Z0B';
const fixture = (id, name) => require(`../fixtures/${id}/valid/${name}.json`);
const valid = (id, value) => c.validate(`${id}@1`, value).valid;

// ── The capability: a read of its own, not a consent purpose ──
const cap = c.capabilities.get('network.ai_training.read');
assert.ok(cap, 'network.ai_training.read is a known capability (an unknown id is refused, so it ships before Network)');
assert.equal(cap.owner, 'network');
assert.notEqual(cap.status, 'retired');
assert.equal(cap.visibility, 'first-party');
assert.equal(cap.inputSchema, 'network.ai-training-check-request@1');
assert.equal(cap.outputSchema, 'network.ai-training-check-result@1');
assert.deepEqual(cap.events, ['network.ai_training.changed']);
assert.deepEqual(cap.implementedBy, ['POST /internal/ai-training/check']);
assert.ok(c.capabilities.check({ cap: ['network.ai_training.read'] }, 'network.ai_training.read').allowed);
assert.ok(!c.capabilities.check({ cap: ['network.consent.read'] }, 'network.ai_training.read').allowed,
    'a consent grant does not read the switch');
assert.ok(!c.capabilities.check({ cap: ['network.ai_activity.read'] }, 'network.ai_training.read').allowed,
    'the AI activity grant does not read the switch');
const network = c.services.get('network');
assert.ok(network.capabilities.includes('network.ai_training.read'), 'the Network manifest lists the read');
assert.ok(network.eventsProduced.includes('network.ai_training.changed'), 'the Network manifest produces the event');

// ── The event: on and off, ordered by revision, nothing else about the person ──
const off = fixture('network.ai_training.changed', 'turned-off');
const on = fixture('network.ai_training.changed', 'turned-on-again');
assert.equal(c.resolve('network.ai_training.changed@1').owner, 'network');
assert.ok(valid('network.ai_training.changed', off), 'off');
assert.ok(valid('network.ai_training.changed', on), 'on again');
assert.equal(off.use_for_training, false);
assert.equal(on.use_for_training, true);
assert.ok(on.revision > off.revision, 'a later change carries a higher revision');
assert.ok(!valid('network.ai_training.changed', { ...off, revision: 0 }), 'revision 0 is the untouched default; an event is a change');
assert.ok(!valid('network.ai_training.changed', { ...off, revision: 1.5 }));
assert.ok(!valid('network.ai_training.changed', { ...off, use_for_training: 'false' }), 'only a boolean');
assert.ok(!valid('network.ai_training.changed', { subject_id: A, revision: 1 }), 'the answer is required');
for (const extra of ['username', 'email', 'display_name', 'changed_at']) {
    assert.ok(!valid('network.ai_training.changed', { ...off, [extra]: 'x' }), `nothing but the switch (${extra})`);
}
assert.ok(!valid('network.ai_training.changed', { ...off, subject_id: 'gst_01JAB2C3D4E5F6G7H8J9K0MNPQ' }), 'guests have no switch');
const ms = Date.parse('2026-12-23T20:00:00.000Z');
const envelope = {
    event_id: c.ids.newId('event', ms), event_type: 'network.ai_training.changed', version: 1, source: 'network',
    actor: { type: 'user', id: A }, timestamp: new Date(ms).toISOString(), visibility: 'internal',
    subject: { type: 'user', id: A, revision: off.revision }, payload: off,
};
assert.ok(c.validate('events.event-envelope@1', envelope).valid, 'Network can queue it in the shared envelope');
const desc = c.schema('network.ai_training.changed').description;
for (const words of ['noai, noimageai', 'ai-train=no', 'never claims to undo', 'not newer', 'keeps the last answer it knew', 'checks again right before', 'treats that person as off']) {
    assert.ok(desc.includes(words), `the event says: ${words}`);
}

// The legacy profile event is unchanged: its consumers keep strict payloads, so the switch never rides in it.
assert.ok(!('use_for_training' in c.schema('network.user.updated').properties));
assert.ok(!('ai_training' in c.schema('network.user.updated').properties));

// ── The read: up to 500 people, every one answered with the switch and its revision ──
assert.ok(valid('network.ai-training-check-request', fixture('network.ai-training-check-request', 'two-people')));
const many = (n) => Array.from({ length: n }, (_, i) => `usr_01JAB2C3D4E5F6G7H8J9K${String(i).padStart(5, '0')}`);
assert.ok(valid('network.ai-training-check-request', { subjects: many(500) }));
assert.ok(!valid('network.ai-training-check-request', { subjects: many(501) }), 'at most 500 a call');
assert.ok(!valid('network.ai-training-check-request', { subjects: [A], purpose: 'ai.train' }), 'not a consent check');
assert.ok(!valid('network.ai-training-check-request', { subjects: ['__proto__'] }));

const answer = fixture('network.ai-training-check-result', 'one-off-one-never-changed');
assert.ok(valid('network.ai-training-check-result', answer));
assert.deepEqual(answer.subjects[B], { use_for_training: true, revision: 0 }, 'never changed: on, revision 0');
assert.equal(answer.subjects[A].use_for_training, false);
// A site that has not heard yet keeps the last known answer: an answer and an event share one revision counter,
// so neither can be mistaken for the newer one. Without the revision the answer is refused.
assert.ok(!valid('network.ai-training-check-result', { ...answer, subjects: { [A]: { use_for_training: false } } }));
assert.ok(!valid('network.ai-training-check-result', { ...answer, subjects: { [A]: { use_for_training: false, revision: -1 } } }));
assert.ok(!valid('network.ai-training-check-result', { ...answer, subjects: { [A]: { use_for_training: null, revision: 2 } } }),
    'no "unknown": an account is on or off');
assert.ok(!valid('network.ai-training-check-result', { subjects: { not_a_person: { use_for_training: true, revision: 0 } }, checked_at: answer.checked_at }));
assert.ok(!valid('network.ai-training-check-result', { subjects: {}, checked_at: answer.checked_at }), 'an empty answer is not an answer');
assert.ok(!valid('network.ai-training-check-result', { subjects: answer.subjects }), 'checked_at is required');
assert.ok(c.schema('network.ai-training-check-result').description.includes('treats the person as off'),
    'a failed read is never taken as on');

// Changes the person does not make by hand. Deleted: the default is on, so answering a deleted account "like one that
// never changed the switch" turned a person who had said off back on for every site that had not erased them yet.
// Merged: the merged-away id answers with the survivor's revision, another counter; a site that knew the old id at a
// higher revision ignored the survivor's off as "not newer". So both are off at a revision above everything known.
const resultDesc = c.schema('network.ai-training-check-result').description;
assert.ok(!resultDesc.includes('unknown or deleted subject answers the same'), 'a deleted account is not "never changed"');
for (const words of ['A deleted account (network.account.deleted@1', 'answers use_for_training false at a revision above its last change, whatever the switch was',
    'the survivor is off if either account was off', "its revision goes above both accounts' last revisions",
    'A person asked but missing from subjects is unanswered']) {
    assert.ok(resultDesc.includes(words), `the answer says: ${words}`);
}
for (const words of ['a revision above every revision the ids involved had', 'is use_for_training false for that account, whatever the switch was',
    'gives the survivor false if either account was off']) {
    assert.ok(desc.includes(words), `the event says: ${words}`);
}
assert.ok(cap.description.includes('A deleted account answers off') && cap.description.includes('off if either account was'),
    'the capability says the same');
// The deleted account's answer and its event fit the shapes: off at a revision above the last one.
assert.ok(valid('network.ai-training-check-result', { subjects: { [A]: { use_for_training: false, revision: on.revision + 1 } }, checked_at: answer.checked_at }));
assert.ok(valid('network.ai_training.changed', { ...on, revision: on.revision + 1, use_for_training: false }));

console.log('network-ai-training: network.ai_training.changed@1, the check request/result and network.ai_training.read');
