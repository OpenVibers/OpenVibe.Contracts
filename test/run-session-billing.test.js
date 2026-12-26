'use strict';
// A desktop's hold and charge on Run's session record (plan 281): run.session@1 1.1.0 carries an optional billing block,
// so a page can show the hold while a desktop on OpenVibe's machines runs and the final charge when it ends. Money is
// integer nano-USD strings, as Billing's own receipts write it; a charge is never shown before it is known, and nothing
// of Billing's receipt (journal or hold ids) leaks onto the record.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const ref = 'run.session@1';
const ok = (doc, why) => { const r = contracts.validate(ref, doc); assert.strictEqual(r.valid, true, `${why}: ${JSON.stringify(r.errors)}`); };
const bad = (doc, why) => assert.strictEqual(contracts.validate(ref, doc).valid, false, why);

const entry = contracts.catalog.find((c) => c.id === 'run.session');
assert.strictEqual(entry.version, '1.1.0', 'run.session@1 carries the additive billing version');
const schema = contracts.schema(ref);
assert.ok(schema.properties.billing, 'run.session@1 types billing');
assert.ok(!schema.required.includes('billing'), 'billing is optional: a session from before it stays valid');
assert.strictEqual(schema.$defs.billing.additionalProperties, false, 'nothing else of the receipt rides along');

for (const f of ['running-desktop.json', 'running-shared.json', 'ended-idle.json', 'placing.json']) ok(read(`fixtures/run.session/valid/${f}`), `${f} (no billing) stays valid`);
const held = read('fixtures/run.session/valid/running-desktop-held.json');
const settled = read('fixtures/run.session/valid/ended-desktop-settled.json');
const refused = read('fixtures/run.session/valid/ended-desktop-refused.json');
ok(held, 'a running desktop shows its hold');
ok(settled, 'an ended desktop shows its final charge');
ok(refused, 'a desktop Billing refused shows nothing charged');
ok({ ...held, kind: 'browser', billing: null }, 'billing null means nothing was asked of Billing');
for (const f of fs.readdirSync(path.join(ROOT, 'fixtures/run.session/invalid')).filter((x) => x.startsWith('billing-'))) {
    bad(read(`fixtures/run.session/invalid/${f}`), `${f} is refused`);
}

const b = (billing, over = {}) => ({ ...held, ...over, billing: { ...held.billing, ...billing } });
const end = { state: 'ended', timings: settled.timings, end: settled.end };
const final = { settled_at: '2026-10-28T10:18:05Z' };
ok(b({ state: 'quoted' }), 'quoted while placing or starting');
ok(b({ state: 'held' }, end), 'an ended desktop may still be held while its settle waits its turn');
ok(b({ state: 'released', charged_nano_usd: '0', ...final }), 'a hold given back while it runs on a machine that does not charge');
ok(b({ state: 'free', charged_nano_usd: '0', ...final }), 'paying not open yet: it runs free');
ok(b({ state: 'unresolved', ...final }, end), 'unresolved: what was charged is not known');
bad(b({ state: 'unresolved', charged_nano_usd: '0', ...final }, end), 'an unresolved charge is never shown as nothing');
bad(b({ state: 'held', settled_at: final.settled_at }), 'a hold is not final');
bad(b({ state: 'released', charged_nano_usd: '0' }), 'a released hold says when');
bad(b({ state: 'settled', charged_nano_usd: '30000000', shortfall_nano_usd: null, ...final }, end), 'a settlement carries its shortfall, 0 included');
bad(b({ hour_nano_usd: '-1' }), 'no negative price');
bad(b({ hold_nano_usd: 100000000 }), 'money is a string, never a JSON number');
bad(b({ state: 'charged' }), 'no state outside the seven');
// A charge is only for a desk that ran on OpenVibe's machines: Run gives the hold back otherwise.
const settledOn = (placement, timings = settled.timings) => ({ ...settled, placement, timings });
for (const trust of ['user-owned', 'partner', 'community']) {
    bad(settledOn({ ...settled.placement, trust }), `a ${trust} machine is never charged here`);
    ok({ ...settledOn({ ...settled.placement, trust }), billing: { ...settled.billing, state: 'released', charged_nano_usd: '0', shortfall_nano_usd: null } }, `a ${trust} machine's hold is given back`);
}
bad(settledOn(null), 'a settlement names the machine it ran on');
bad(settledOn(settled.placement, { ...settled.timings, started_at: null }), 'a desk that never started is never charged');
ok({ ...settledOn(settled.placement, { ...settled.timings, started_at: null }), usage: { desk_seconds: 0 }, billing: { ...settled.billing, state: 'released', charged_nano_usd: '0', shortfall_nano_usd: null } }, 'a desk that never started gives its hold back');
const noHour = b({}); delete noHour.billing.hour_nano_usd;
bad(noHour, 'the price it is held at is always said');

const bundle = read('generated/json-schema/bundle.json');
assert.ok(bundle.contracts['run.session'].schema.properties.billing, 'generated JSON Schema carries billing');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const runSessionType = dts.slice(dts.indexOf('export type RunSession = {'), dts.indexOf('\n};', dts.indexOf('export type RunSession = {')));
for (const field of ['state', 'hour_nano_usd', 'hold_nano_usd', 'charged_nano_usd', 'shortfall_nano_usd', 'settled_at']) {
    assert.ok(new RegExp(`\\b${field}: `).test(runSessionType.slice(runSessionType.indexOf('billing?:'))), `generated RunSession types billing.${field}`);
}

console.log('run session billing: all checks passed');
