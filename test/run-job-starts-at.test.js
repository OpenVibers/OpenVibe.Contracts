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

// RFC 3339 allows a lower-case z (section 5.6) and Node parses it; a leap second (:60) passes the
// date-time format but Date.parse answers NaN, so Run could not tell when to place the job.
assert.strictEqual(contracts.validate(CREATE, { ...plain, starts_at: '2026-12-23T08:00:00z' }).valid, true, 'a lower-case z is an RFC 3339 offset');
assert.ok(Number.isNaN(Date.parse('2026-12-31T23:59:60Z')), 'Node cannot place a leap second');
assert.strictEqual(contracts.validate(CREATE, { ...plain, starts_at: '2026-12-31T23:59:60Z' }).valid, false, 'a leap second is refused: no time to wait for');
assert.strictEqual(contracts.validate(CREATE, { ...plain, starts_at: '2026-12-31T23:59:60.5+01:00' }).valid, false, 'a leap second with an offset is refused');

// The six run.job.* events are the read result's projection with timings carried whole (OpenVibe.Run
// server/jobs/events.js payloadOf: timings: job.timings, checked against the released contract before
// the outbox). Their timings must take starts_at, set or null, or every job's events are refused.
for (const state of ['queued', 'started', 'succeeded', 'failed', 'cancelled', 'expired']) {
    const id = `run.job.${state}`;
    assert.strictEqual(contracts.catalog.find((c) => c.id === id).version, '1.1.0', `${id}@1 carries the additive starts_at version`);
    const dir = path.join(ROOT, 'fixtures', id, 'valid');
    for (const f of fs.readdirSync(dir)) {
        const ev = read(path.join('fixtures', id, 'valid', f));
        assert.strictEqual(contracts.validate(`${id}@1`, ev).valid, true, `${id} ${f} without starts_at stays valid`);
        for (const at of ['2026-10-04T18:00:00.000Z', null]) {
            const r = contracts.validate(`${id}@1`, { ...ev, timings: { ...ev.timings, starts_at: at } });
            assert.strictEqual(r.valid, true, `${id} ${f} with timings.starts_at ${at}: ${JSON.stringify(r.errors)}`);
        }
        assert.strictEqual(contracts.validate(`${id}@1`, { ...ev, timings: { ...ev.timings, starts_at: 'soon' } }).valid, false, `${id} starts_at is a date-time`);
    }
}
assert.strictEqual(contracts.validate('run.job.queued@1', read('fixtures/run.job.queued/valid/waiting-for-start.json')).valid, true, 'a queued event shows when the job starts');

// The lifetime runs from the later of creation and starts_at: a starts_at already past places the job at
// once, so counting ttl_ms from that past time would expire it before any node could take it.
const later = /later of (its )?(creation|created_at) and (timings\.)?starts_at/;
const schemaOf = (id) => contracts.schema(id);
assert.match(schemaOf(CREATE).properties.ttl_ms.description, later, 'create ttl_ms counts from the later of creation and starts_at');
assert.match(schemaOf(CREATE).properties.starts_at.description, later, 'starts_at says ttl_ms counts from the later of the two');
assert.match(schemaOf(READ).properties.ttl_ms.description, later, 'read ttl_ms counts from the later of the two');
assert.match(schemaOf(READ).properties.timings.properties.starts_at.description, later, 'timings.starts_at says ttl_ms counts from the later of the two');

const bundle = read('generated/json-schema/bundle.json');
assert.ok(bundle.contracts['run.job-create-request'].schema.properties.starts_at, 'generated JSON Schema carries starts_at on the create body');
assert.ok(bundle.contracts['run.job-read-result'].schema.properties.timings.properties.starts_at, 'generated JSON Schema carries timings.starts_at');
const openapi = JSON.stringify(read('generated/openapi/run.json'));
assert.ok(openapi.includes('"starts_at"'), 'generated Run OpenAPI carries starts_at');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(/starts_at\?: string;/.test(dts), 'generated types carry starts_at');

console.log('run job starts_at: all checks passed');
