'use strict';

// Plan 271: a service can ask Codes for a coding task on OpenVibe's hosted workers, with a budget, and the task
// answers whether Run proved it ran there and how its bill compares with that budget.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { validate, capabilities, resolve } = require('..');

const ROOT = path.join(__dirname, '..');
const ok = (ref, value) => validate(ref, value).valid;
const base = { repo: 'https://github.com/OpenVibers/OpenVibe.Codes', prompt: 'Fix the failing test' };
const key = 'act_01M4XF00000000000000000000:step-3';

// The request: own is the default, hosted needs a budget and an idempotency key, and an own task takes no budget.
assert.equal(ok('codes.task-start-request@1', base), true, 'an own-machine task is unchanged');
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'own' }), true);
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'hosted', budget: { usd: 2, minutes: 30 }, idempotency_key: key }), true);
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'hosted', budget: { usd: 0.25 }, idempotency_key: key }), true);
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'hosted', idempotency_key: key }), false, 'hosted without a budget');
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'hosted', budget: { usd: 2 } }), false, 'hosted without a key');
assert.equal(ok('codes.task-start-request@1', { ...base, budget: { usd: 2 } }), false, 'a budget on an own-machine task');
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'own', budget: { usd: 2 } }), false);
assert.equal(ok('codes.task-start-request@1', { ...base, worker: 'cloud' }), false);

// The budget: money above 0 with an outer cap, whole minutes, nothing else.
for (const usd of [0, -1, 100.01, '2', null]) assert.equal(ok('codes.hosted-budget@1', { usd }), false, `usd ${usd}`);
for (const minutes of [0, 241, 1.5, '30']) assert.equal(ok('codes.hosted-budget@1', { usd: 2, minutes }), false, `minutes ${minutes}`);
assert.equal(ok('codes.hosted-budget@1', { minutes: 30 }), false);
assert.equal(ok('codes.hosted-budget@1', { usd: 2, cents: 200 }), false);
assert.equal(ok('codes.hosted-budget@1', { usd: 100, minutes: 240 }), true);

// The evidence: proven has no why, unproven names one, and an unread bill is never within.
const evidence = { budget: { usd: 2 }, proven: true, why: null, bill: 'within', spent_usd: 0.4, seconds: 300 };
assert.equal(ok('codes.hosted-evidence@1', evidence), true);
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, why: 'not_placed' }), false);
for (const why of ['not_hosted_trust', 'not_placed', 'never_started']) {
    assert.equal(ok('codes.hosted-evidence@1', { ...evidence, proven: false, why, bill: 'unread', spent_usd: null, seconds: null }), true, why);
}
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, proven: false }), false, 'unproven without why');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, spent_usd: null }), false, 'unread money called within');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, spent_usd: null, bill: 'pending' }), false);
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, spent_usd: null, bill: 'over', seconds: 2400 }), true, 'over on time alone');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, bill: 'billed' }), false);
// Within is a final reading of both counters: with Run's seconds never read, the minutes were never compared.
assert.equal(ok('codes.hosted-evidence@1', { budget: { usd: 2, minutes: 30 }, proven: true, why: null, bill: 'within', spent_usd: 0.4, seconds: null }), false, 'unread time called within');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, seconds: null, bill: 'pending' }), true, 'money read, time not: pending');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, seconds: null, bill: 'over', spent_usd: 2.5 }), true, 'over on money alone');
// Over is a reading past the budget: with nothing read there is nothing past it.
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, spent_usd: null, seconds: null, bill: 'over' }), false, 'over with nothing read');
// Seconds are Run's own reading (run.job-read-result@1 usage.seconds = wall_ms / 1000), a fraction: a real answer is valid.
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, seconds: 610.437 }), true, 'Run metered seconds with a fraction');
assert.equal(ok('codes.hosted-evidence@1', { ...evidence, seconds: -0.5 }), false, 'negative seconds');
const { why, ...noWhy } = evidence;
assert.equal(ok('codes.hosted-evidence@1', noWhy), false, 'why is always stated');

// Both task majors carry it, as the evidence or null; a task without it is unchanged.
// Each schema the PR adds a field to is a new minor above main's: codes.task@2 2.2.0 is pinned_at and archived_at (#607).
assert.equal(resolve('codes.task-start-request@1').version, '1.3.0');
assert.equal(resolve('codes.task@1').version, '1.2.0');
assert.equal(resolve('codes.task@2').version, '2.3.0', 'hosted on codes.task@2 is 2.3.0, after main\'s 2.2.0');
const task = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/codes.task/valid/queued.json'), 'utf8'));
for (const ref of ['codes.task@1', 'codes.task@2']) {
    assert.equal(ok(ref, task), true, ref);
    assert.equal(ok(ref, { ...task, hosted: null }), true, `${ref} hosted null`);
    assert.equal(ok(ref, { ...task, hosted: evidence }), true, `${ref} hosted`);
    assert.equal(ok(ref, { ...task, hosted: { ...evidence, seconds: 610.437 } }), true, `${ref} hosted with Run's fractional seconds`);
    assert.equal(ok(ref, { ...task, hosted: { ...evidence, proven: 'yes' } }), false, `${ref} bad evidence`);
}

// The capability says what hosted means, and the generated artifacts show the new fields.
const cap = capabilities.get('codes.task.start');
assert.match(cap.description, /worker hosted/);
assert.match(cap.description, /off by default/);
const ts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.match(ts, /worker\?: "own" \| "hosted"/);
const openapi = fs.readFileSync(path.join(ROOT, 'generated/openapi/codes.json'), 'utf8');
assert.match(openapi, /codes\.hosted-evidence@1/);
assert.match(openapi, /"worker"/);

console.log('codes hosted worker: the worker choice, its budget and key, the evidence and the bill, in both task majors');
