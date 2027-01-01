'use strict';
// A debit from a Vibes balance carries the units the person approved (review of OpenVibe.Live #1767): POST
// /api/v1/subscriptions with source credit may name expected_bits, and Billing answers 409 billing.amount_changed
// instead of debiting another number at its rate of the moment, also on a replay of a key that never landed.
// billing.subscription-request@1 goes to 1.1.0 with the field; Billing then enforces it, Live sends it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const REF = 'billing.subscription-request@1';
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/billing.subscription-request', kind, `${name}.json`), 'utf8'));

ok(contracts.catalog.find((c) => c.id === 'billing.subscription-request').version === '1.1.0', 'billing.subscription-request goes to 1.1.0 for expected_bits');
const schema = contracts.schema('billing.subscription-request');
const prop = schema.anyOf[0].properties.expected_bits;
ok(prop && prop.type === 'integer' && prop.minimum === 0, 'expected_bits is a whole number of bits, 0 or more');
ok(/billing\.amount_changed/.test(prop.description) && /cost_bits/.test(prop.description), 'the field names the refusal and the new number it carries');
ok(/billing\.amount_changed/.test(schema.description) && /never landed/.test(schema.description), 'the body says a replay of a key that never landed is checked too');

const approved = fixture('valid', 'expected-bits');
ok(contracts.validate(REF, approved).valid, 'a credit period naming the approved bits is valid');
const { expected_bits: _drop, ...without } = approved;
ok(contracts.validate(REF, without).valid, 'a body without expected_bits still validates (every earlier caller, every journalled replay)');
const { source: _source, ...noSource } = approved;
ok(contracts.validate(REF, { ...noSource, expected_bits: 0 }).valid, 'source defaults to credit, and 0 bits is a number Billing can work out');
for (const value of ['500', 500.5, -1, null, true, {}]) ok(!contracts.validate(REF, { ...approved, expected_bits: value }).valid, `expected_bits ${JSON.stringify(value)} is refused`);
ok(!contracts.validate(REF, fixture('invalid', 'expected-bits-string')).valid, 'the string fixture is refused');
ok(!contracts.validate(REF, fixture('invalid', 'expected-bits-with-receipt')).valid, 'a receipt debits no Vibes: naming expected_bits with it is refused');
const receipt = fixture('invalid', 'expected-bits-with-receipt');
delete receipt.expected_bits;
ok(contracts.validate(REF, receipt).valid, 'the same receipt body without expected_bits is valid');

ok(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8').includes('"expected_bits"'), 'the generated bundle carries expected_bits');
ok(/expected_bits\?:\s*number/.test(fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8')), 'the generated types carry expected_bits');

console.log(`billing-expected-bits: ${checks} checks passed`);
