'use strict';
// A Run job may wait for an approved event before it is placed (plan 377): run.job-create-request@1
// 1.2.0 takes an optional waits_for { topic, filter }, held by Run as an openvibe-sdk createPgWaits
// event wait, and run.job-read-result@1 1.2.0 shows it. A job without one validates exactly as before.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const CREATE = 'run.job-create-request@1';
const READ = 'run.job-read-result@1';
const ok = (body, why) => { const r = contracts.validate(CREATE, body); assert.strictEqual(r.valid, true, `${why}: ${JSON.stringify(r.errors)}`); };
const no = (body, why) => assert.strictEqual(contracts.validate(CREATE, body).valid, false, why);

for (const id of ['run.job-create-request', 'run.job-read-result']) {
    assert.strictEqual(contracts.catalog.find((c) => c.id === id).version, '1.2.0', `${id}@1 carries the additive waits_for version`);
}

const body = read('fixtures/run.job-create-request/valid/waits-for-event.json');
ok(body, 'a job that waits for an event validates');
const { waits_for: _drop, ...plain } = body;
ok(plain, 'a job without waits_for stays valid');
ok({ ...plain, waits_for: { topic: 'media.object.ready' } }, 'the filter is optional');
ok({ ...plain, waits_for: { topic: 'media.object.ready', filter: {} } }, 'an empty filter takes any event of the topic');

// The topic is one exact event type, as createPgWaits' offer() reads event_type: no wildcard, no
// upper case, at least two segments, at most 200 characters.
for (const topic of ['media.*', 'media', 'Media.Object.Ready', 'media..ready', '', 7, null, `a.${'b'.repeat(199)}`]) {
    no({ ...plain, waits_for: { topic } }, `topic ${JSON.stringify(topic)} is refused`);
}
no({ ...plain, waits_for: {} }, 'a wait names its topic');
no({ ...plain, waits_for: { topic: 'media.object.ready', from: '2026-12-27T00:00:00Z' } }, 'a wait takes only topic and filter');
no({ ...plain, waits_for: 'media.object.ready' }, 'waits_for is an object');

// The account topics are never a job's start: no job runs on someone's export or deletion.
assert.strictEqual(contracts.validate(CREATE, read('fixtures/run.job-create-request/invalid/waits-for-account-topic.json')).valid, false,
    'network.account.* is refused');
for (const topic of ['network.account.export_requested', 'network.account.deleted']) no({ ...plain, waits_for: { topic } }, `${topic} is refused`);
ok({ ...plain, waits_for: { topic: 'network.project.archived' } }, 'another network topic is the operator\'s to approve');

// The filter is the one createPgWaits takes (its checkClauses): at most eight clauses on the paths a
// wait may read, each a short scalar or up to twelve of them. Anything else would pass here and then
// be refused by the wait (422 events.wait_invalid) after Run had already accepted the shape.
const w = (filter) => ({ ...plain, waits_for: { topic: 'media.object.ready', filter } });
for (const p of ['payload.kind', 'payload.a.b.c.d.e.f', 'subject.id', 'subject.type', 'actor.id', 'actor.type', 'source', 'trace_id']) {
    ok(w({ [p]: 'x' }), `path ${p} is one a wait may read`);
}
for (const p of ['payload', 'payload.a.b.c.d.e.f.g', 'payload.a-b', 'subject.name', 'event_type', 'occurred_at', `payload.${'k'.repeat(65)}`]) {
    no(w({ [p]: 'x' }), `path ${p} is refused`);
}
ok(w({ 'payload.n': 3, 'payload.b': false, 'payload.s': 's'.repeat(200) }), 'a number, a boolean and a 200-character string are values');
ok(w({ 'payload.kind': Array.from({ length: 12 }, (_, i) => `k${i}`) }), 'twelve values, any one matches');
for (const [v, why] of [[[], 'an empty list'], [Array.from({ length: 13 }, (_, i) => i), 'thirteen values'], ['s'.repeat(201), 'a 201-character string'],
    [null, 'null'], [{ a: 1 }, 'an object'], [[['a']], 'a nested list'], ['a\u0000b', 'a NUL']]) {
    no(w({ 'payload.kind': v }), `${why} is refused as a value`);
}
const nine = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`payload.k${i}`, i]));
no(w(nine), 'nine clauses are refused');
const { 'payload.k8': _k8, ...eight } = nine;
ok(w(eight), 'eight clauses are taken');

// One wait per job: a start time or an event, never both.
no({ ...body, starts_at: '2026-12-28T09:00:00Z' }, 'starts_at with waits_for is refused');
ok({ ...plain, starts_at: '2026-12-28T09:00:00Z' }, 'starts_at alone stays valid');

// The wait ends with the job's ttl_ms, and createPgWaits' shortest event wait is one minute.
no({ ...body, ttl_ms: 59999 }, 'a job that waits for an event lives at least a minute');
ok({ ...body, ttl_ms: 60000 }, 'one minute is enough');
ok({ ...plain, ttl_ms: 1000 }, 'a job that waits for nothing keeps its one-second floor');
const { ttl_ms: _t, ...noTtl } = body;
ok(noTtl, 'the default ttl_ms (limits.wall_ms plus 600000) is always over a minute');

// What Run promises about the wait, which its code and tests are held to.
const create = contracts.schema(CREATE);
const desc = create.$defs.waits_for.description;
assert.match(desc, /approved[\s\S]*run\.job\.waits_for_off[\s\S]*run\.job\.wait_topic_not_approved/, 'only an approved topic is taken, with both refusals named');
assert.match(desc, /verified/, 'only a verified delivery releases the job');
assert.match(desc, /ttl_ms[\s\S]*expired with run\.job\.ttl/, 'with no event the job expires at its ttl');
assert.match(desc, /never stored[\s\S]*redelivery releases nothing more/, 'the event is matched, never kept, and releases once');
assert.match(desc, /confirmed again[\s\S]*admin or owner[\s\S]*cannot answer[\s\S]*run\.job\.requester_unconfirmed/, 'a delegated job is confirmed again when its wait ends, failing closed');
assert.match(desc, /off the approved list releases no job/, 'a topic taken off the list releases nothing');
assert.match(create.properties.ttl_ms.description, /waits_for counts it from creation/, 'ttl_ms says how it bounds an event wait');

// The read result shows the wait; a read without it (every producer before 1.2.0) stays valid.
const queued = read('fixtures/run.job-read-result/valid/queued-until-event.json');
assert.strictEqual(contracts.validate(READ, queued).valid, true, 'a queued job shows the event it waits for');
assert.strictEqual(contracts.validate(READ, { ...queued, waits_for: null }).valid, true, 'waits_for may be null');
assert.strictEqual(contracts.validate(READ, read('fixtures/run.job-read-result/valid/queued.json')).valid, true, 'a read without waits_for stays valid');
assert.strictEqual(contracts.validate(READ, { ...queued, waits_for: { topic: 'media.*' } }).valid, false, 'the read holds the same shape');
const expired = {
    ...queued, state: 'expired', timings: { ...queued.timings, finished_at: '2026-10-04T11:00:00.000Z' }, exit: { reason: 'ttl', code: null },
    error: { code: 'run.job.ttl', detail: 'ttl_ms ran out before a media.object.ready event came' },
};
const r = contracts.validate(READ, expired);
assert.strictEqual(r.valid, true, `a job whose event never came reads expired: ${JSON.stringify(r.errors)}`);
assert.match(contracts.schema(READ).$defs.error.properties.code.description, /waits_for event did not come/, 'the read result says what run.job.ttl covers');

const bundle = read('generated/json-schema/bundle.json');
assert.ok(bundle.contracts['run.job-create-request'].schema.properties.waits_for, 'generated JSON Schema carries waits_for on the create body');
assert.ok(bundle.contracts['run.job-read-result'].schema.properties.waits_for, 'generated JSON Schema carries waits_for on the read');
assert.ok(JSON.stringify(read('generated/openapi/run.json')).includes('"waits_for"'), 'generated Run OpenAPI carries waits_for');
assert.ok(/waits_for\?:/.test(fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8')), 'generated types carry waits_for');

console.log('run job waits_for: all checks passed');
