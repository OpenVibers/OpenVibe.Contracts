'use strict';
// A machine's owner chooses whose jobs may use its internet connection (OpenVibe.Bot devices.network_for, Bot #968).
// platform.resource-offer@1 (1.2.0) carries the choice as `network_for`, so Run's placer can send another person's
// networked job or desk elsewhere instead of having Bot refuse it with bot.network_owner_only.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const REF = 'platform.resource-offer@1';
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/platform.resource-offer', kind, `${name}.json`), 'utf8'));

ok(contracts.catalog.find((c) => c.id === 'platform.resource-offer').version === '1.2.0', 'platform.resource-offer goes to 1.2.0 for network_for');
const prop = contracts.schema('platform.resource-offer').properties.network_for;
ok(prop && prop.type === 'string', 'the offer has a network_for string');
assert.deepEqual(prop.enum, ['owner', 'everyone']); checks++;
ok(/bot\.network_owner_only/.test(prop.description) && /public or openvibe-only/.test(prop.description), 'the description names the nets it bars and the refusal code');
ok(!contracts.schema('platform.resource-offer').required.includes('network_for'), 'network_for is optional');

const lent = fixture('valid', 'network-for-owner');
for (const value of ['owner', 'everyone']) ok(contracts.validate(REF, { ...lent, network_for: value }).valid, `network_for ${value} is valid`);
const { network_for: _drop, ...without } = lent;
ok(contracts.validate(REF, without).valid, 'an offer without network_for still validates (every earlier offer does)');
for (const value of ['friends', 'Owner', '', null, true, 1]) ok(!contracts.validate(REF, { ...lent, network_for: value }).valid, `network_for ${JSON.stringify(value)} is refused`);
ok(contracts.validate(REF, fixture('valid', 'network-for-everyone')).valid, 'a lent desk host may say everyone');
ok(!contracts.validate(REF, fixture('invalid', 'unknown-network-for')).valid, 'the invalid fixture is refused');

ok(fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8').includes('"network_for"'), 'the generated bundle carries network_for');
ok(/network_for\?:\s*"owner"\s*\|\s*"everyone"/.test(fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8')), 'the generated types carry network_for');

console.log(`platform-network-for: ${checks} checks passed`);
