'use strict';
// desk.v1 recheck: a receipt never reads as success when a step failed, and a secret field never
// carries its text. A batch is confirmed only when every step is confirmed; verified is true only on
// a confirmed receipt; a secret element reports secret_length, never value (a digit string such as a
// one-time code cannot be told from a length).
const assert = require('assert');
const contracts = require('..');

const receipt = (v) => contracts.validate('link.desk-receipt@1', v).valid;
const refusedStep = { outcome: 'refused', duration_ms: 1, refusal: { code: 'stale_state', hint: 'Observe the window again.' } };
const okStep = { outcome: 'confirmed', verified: true, duration_ms: 4 };

assert.ok(receipt({ outcome: 'confirmed', verified: true, duration_ms: 9, steps: [okStep, okStep] }), 'a batch whose steps all held is confirmed');
assert.ok(!receipt({ outcome: 'confirmed', verified: true, duration_ms: 9, steps: [okStep, refusedStep] }), 'a batch with a refused step is never confirmed');
assert.ok(!receipt({ outcome: 'confirmed', verified: true, duration_ms: 9, steps: [okStep, { outcome: 'unverifiable', duration_ms: 2 }] }), 'a batch with an unchecked step is never confirmed');
assert.ok(receipt({ outcome: 'partial', duration_ms: 9, steps: [okStep, refusedStep] }), 'a batch that stopped part-way is partial');
assert.ok(!receipt({ ...refusedStep, verified: true }), 'a refusal is never verified');
for (const outcome of ['unverifiable', 'suspected_noop']) {
    assert.ok(receipt({ outcome, duration_ms: 3 }), `${outcome} without verified`);
    assert.ok(!receipt({ outcome, verified: true, duration_ms: 3 }), `${outcome} is never verified`);
    assert.ok(receipt({ outcome, verified: false, duration_ms: 3 }), `${outcome} may say verified false`);
}
assert.ok(!receipt({ outcome: 'partial', verified: true, duration_ms: 9, steps: [okStep] }), 'a partial batch is never verified');
// A refusal means nothing was done, so a receipt carrying one never reads as confirmed: not on its own,
// and not as a step hidden inside a confirmed batch.
assert.ok(!receipt({ ...okStep, refusal: refusedStep.refusal }), 'a confirmed receipt never carries a refusal');
assert.ok(!receipt({ outcome: 'confirmed', verified: true, duration_ms: 9, steps: [okStep, { ...okStep, refusal: refusedStep.refusal }] }), 'a refused step dressed as confirmed never confirms a batch');
// A batch stops at its first failure: one with a refused step stopped, so its top line is partial or
// refused, never "done" (unverifiable) or "sent" (suspected_noop).
for (const outcome of ['unverifiable', 'suspected_noop']) {
    assert.ok(!receipt({ outcome, duration_ms: 9, steps: [okStep, refusedStep] }), `a batch with a refused step is never ${outcome}`);
    assert.ok(receipt({ outcome, duration_ms: 9, steps: [okStep, { outcome: 'unverifiable', duration_ms: 2 }] }), `a ${outcome} batch without a refusal stays valid`);
}
assert.ok(receipt({ ...refusedStep, steps: [refusedStep] }), 'a batch refused at its first step is refused');

const state = (element) => ({ state_id: 's1', epoch: 1, kind: 'full', root: { id: 'w1', type: 'window', title: 'Sign in' }, elements: [element] });
const stateOk = (el) => contracts.validate('link.desk-state@1', state(el)).valid;
const secret = { token: 'e1', role: 'textbox', states: ['focused', 'secret'] };
assert.ok(stateOk({ ...secret, secret_length: 6 }), 'a secret field reports its length');
assert.ok(!stateOk({ ...secret, value: '482913' }), 'a secret one-time code never appears as value');
assert.ok(!stateOk({ ...secret, value: '6' }), 'a secret field has no value at all');
assert.ok(stateOk({ token: 'e2', role: 'textbox', value: '482913' }), 'a plain field still reports its value');

assert.strictEqual(contracts.catalog.find((c) => c.id === 'link.desk-receipt').version, '1.0.1');
assert.strictEqual(contracts.catalog.find((c) => c.id === 'link.desk-state').version, '1.1.0');
console.log('Desk receipts: no false success; secret fields carry no text');
