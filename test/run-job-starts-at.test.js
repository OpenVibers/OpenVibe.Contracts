'use strict';
// A Run job may name the earliest time it is placed (plan 377): run.job-create-request@1 1.1.0
// takes an optional starts_at, an RFC 3339 date-time with its offset, and run.job-read-result@1
// 1.1.0 echoes it in timings. A job without one validates exactly as before.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const CREATE = 'run.job-create-request@1';
const READ = 'run.job-read-result@1';

for (const id of ['run.job-create-request', 'run.job-read-result']) {
    assert.strictEqual(contracts.catalog.find((c) => c.id === id).version, '1.1.0', `${id}@1 carries the additive starts_at version`);
}

const body = read('fixtures/run.job-create-request/valid/scheduled-start.json');
assert.strictEqual(contracts.validate(CREATE, body).valid, true, 'a job with starts_at validates');
const { starts_at: _drop, ...plain } = body;
assert.strictEqual(contracts.validate(CREATE, plain).valid, true, 'a job without starts_at stays valid');
for (const at of ['2026-12-23T08:00:00Z', '2026-12-23T08:00:00.250Z', '2026-12-23T09:00:00+01:00']) {
    assert.strictEqual(contracts.validate(CREATE, { ...plain, starts_at: at }).valid, true, `${at} is accepted`);
}
for (const at of ['2026-12-23T09:00:00', '2026-12-23', 'tomorrow', '', 1798000000000, null]) {
    assert.strictEqual(contracts.validate(CREATE, { ...plain, starts_at: at }).valid, false, `${JSON.stringify(at)} is refused`);
}
assert.strictEqual(contracts.validate(CREATE, read('fixtures/run.job-create-request/invalid/start-without-offset.json')).valid, false,
    'a time without its offset is refused: it would mean two things');

const queued = read('fixtures/run.job-read-result/valid/queued-until-start.json');
assert.strictEqual(contracts.validate(READ, queued).valid, true, 'a queued job shows when it starts');
assert.strictEqual(contracts.validate(READ, read('fixtures/run.job-read-result/valid/queued.json')).valid, true, 'a job read without starts_at stays valid');
assert.strictEqual(contracts.validate(READ, { ...queued, timings: { ...queued.timings, starts_at: null } }).valid, true, 'starts_at may be null');
assert.strictEqual(contracts.validate(READ, { ...queued, timings: { ...queued.timings, starts_at: 'soon' } }).valid, false, 'starts_at is a date-time');

const bundle = read('generated/json-schema/bundle.json');
assert.ok(bundle.contracts['run.job-create-request'].schema.properties.starts_at, 'generated JSON Schema carries starts_at on the create body');
assert.ok(bundle.contracts['run.job-read-result'].schema.properties.timings.properties.starts_at, 'generated JSON Schema carries timings.starts_at');
const openapi = JSON.stringify(read('generated/openapi/run.json'));
assert.ok(openapi.includes('"starts_at"'), 'generated Run OpenAPI carries starts_at');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(/starts_at\?: string;/.test(dts), 'generated types carry starts_at');

console.log('run job starts_at: all checks passed');
