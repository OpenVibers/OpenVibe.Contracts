'use strict';
// bench.match@1 1.1.0 (plan 275): each side may carry the model it was asked for next to the model that answered and
// the AI receipt, so a comparison claims two opinions only where two models are proved. Matches recorded before
// 1.1.0 (no such fields) still validate.
const assert = require('assert');
const contracts = require('..');

const ID = 'bench.match@1';
const side = (slot, extra = {}) => ({ slot, entrant: `agent:api+deepseek-chat#${slot === 'a' ? '3f9a1c22aa00bb11' : '9b7e2d10cc22dd33'}`, ...extra });
const match = (a, b = {}) => ({
    id: 'mat_01KA0000000000000000000010', source: 'codes', task: { kind: 'code' },
    slots: [side('a', a), side('b', b)], judgements: [], at: '2026-12-24T02:00:00Z',
});
const ok = (doc, why) => {
    const r = contracts.validate(ID, doc);
    assert.strictEqual(r.valid, true, `${why}: ${JSON.stringify(r.errors)}`);
};
const refused = (doc, why) => assert.strictEqual(contracts.validate(ID, doc).valid, false, why);

assert.strictEqual(contracts.catalog.find((c) => c.id === 'bench.match').version, '1.1.0', 'an additive minor');

// A match from before 1.1.0 names no model on its sides.
ok(match({}), 'a side with no model proof');

// The proof Codes sends for a race side: asked, answered, matched, and the AI receipt.
ok(match(
    { requested_model: 'deepseek-chat', received_model: 'deepseek/deepseek-chat@v3', model_matched: true, receipt_id: 'rcpt_01KA0000000000000000000001' },
    { requested_model: 'deepseek-reasoner', received_model: 'deepseek/deepseek-chat@v3', model_matched: false, receipt_id: 'rcpt_01KA0000000000000000000002' },
), 'one side answered by the asked model, the other by another one');

// Unknown is said as null, never as a match.
ok(match({ requested_model: 'auto', received_model: 'deepseek-chat', model_matched: null }), 'a routed request cannot be matched');
ok(match({ requested_model: 'gpt-5', received_model: null, model_matched: null, receipt_id: null }), 'an answer that named no model');

// A verdict needs both models named.
refused(match({ requested_model: 'gpt-5', model_matched: true }), 'matched without the model that answered');
refused(match({ requested_model: 'gpt-5', received_model: null, model_matched: true }), 'matched with a null model that answered');
refused(match({ received_model: 'gpt-5', model_matched: true }), 'matched without the model asked for');
refused(match({ requested_model: 'gpt-5', received_model: null, model_matched: false }), 'mismatched without the model that answered');
refused(match({ model_matched: 'yes' }), 'a verdict is a boolean or null');

// Only an AI receipt id rides along, never free text; names stay bounded and non-empty.
refused(match({ receipt_id: 'the prompt was: fix my login' }), 'free text as a receipt');
refused(match({ receipt_id: 'rcpt_' }), 'an empty receipt id');
refused(match({ requested_model: '' }), 'an empty model name');
refused(match({ received_model: 'm'.repeat(301) }), 'an unbounded model name');

// Nothing else rides on a side.
refused(match({ answered_by: 'gpt-5' }), 'an undeclared field on a side');

console.log('bench.match@1 model proof: ok');
