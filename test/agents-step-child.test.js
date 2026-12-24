'use strict';
// agents.step@1 1.4.0 (plan 126, Q9): a KIND child step carries the child run's state as a field (CHILD), so Actor,
// Codes and the Design example nest a sub-agent's status, approval, spend and answer from the contract, not from TEXT.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ref = 'agents.step@1';
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'fixtures/agents.step');
const fixture = (kind, name) => JSON.parse(fs.readFileSync(path.join(DIR, kind, `${name}.json`), 'utf8'));
let n = 0;
function check(value, valid, label, errorPath) {
    const result = contracts.validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (errorPath) assert.ok(result.errors.some(e => e.path === errorPath), `${label}: an error names ${errorPath}, got ${JSON.stringify(result.errors)}`);
    n++;
}

const entry = contracts.catalog.find(c => c.id === 'agents.step');
assert.equal(entry.version, '1.4.0', 'an added optional field is a minor version');
const step = contracts.schema(ref);
const run = contracts.schema('agents.run@1');
assert.deepEqual(step.required, ['run_id', 'seq', 'kind', 'started_at'], 'CHILD stays optional');
assert.match(step.description, /Since 1\.4\.0/);

// One schema: the child's words are agents.run@1's, word for word.
const child = step.properties.child;
assert.deepEqual(child.properties.status.enum, run.properties.status.enum, 'child.status is agents.run@1 STATUS');
assert.deepEqual(child.properties.waiting.properties.for.enum, run.properties.waiting.properties.for.enum, 'child.waiting.for is agents.run@1 WAITING.FOR');
assert.equal(child.properties.ref.pattern, run.properties.ref.pattern, 'child.ref is an agents.run@1 REF');
assert.equal(child.properties.role.pattern, run.properties.role.pattern, 'child.role is an agents.run@1 ROLE');

// A child run as agents.run@1 has it fits in CHILD unchanged: its agent's face and harness, its spend by rung and
// its whole answer. Only the step's own pairing (an ended child says when it ended) is added where a run omits it.
const RUNS = path.join(ROOT, 'fixtures/agents.run/valid');
for (const file of fs.readdirSync(RUNS)) {
    const r = JSON.parse(fs.readFileSync(path.join(RUNS, file), 'utf8'));
    const copy = { run_id: r.id };
    for (const k of ['ref', 'title', 'agent', 'role', 'status', 'doing', 'waiting', 'cost', 'result_summary', 'ended_at']) if (r[k] !== undefined) copy[k] = r[k];
    if (['done', 'failed', 'stopped'].includes(copy.status) && !copy.ended_at) copy.ended_at = '2026-11-12T10:30:00Z';
    check({ run_id: 'tsk_parent', seq: 3, kind: 'child', started_at: '2026-11-12T10:00:00Z', child_run: r.id, child: copy }, true, `agents.run@1 ${file} as a child`);
}
const at = fixture('valid', 'a-child-at-work');
check({ ...at, child: { ...at.child, agent: { id: 'agt_reviewer' } } }, true, 'an agents.run@1 agent with only its id');
check({ ...at, child: { ...at.child, result_summary: 'x'.repeat(8000) } }, true, 'an agents.run@1 answer of 8000 characters');
check({ ...at, child: { ...at.child, result_summary: 'x'.repeat(8001) } }, false, 'an answer longer than agents.run@1 allows', '/child/result_summary');

// CHILD.RUN_ID is CHILD_RUN: a step with CHILD still names its child where a 1.3.0 reader looks.
check({ ...at, child_run: null }, false, 'a step with CHILD and a null CHILD_RUN', '/child_run');
const { child_run: _gone, ...withoutRun } = at;
check(withoutRun, false, 'a step with CHILD and no CHILD_RUN', '/');

// Every run status a child can be in has its own fixture, and each one validates.
const seen = new Set();
for (const file of fs.readdirSync(path.join(DIR, 'valid'))) {
    const value = fixture('valid', file.replace(/\.json$/, ''));
    check(value, true, file);
    if (value.child) {
        seen.add(value.child.status);
        assert.equal(value.kind, 'child', `${file}: a step with CHILD is KIND child`);
        assert.equal(value.child_run, value.child.run_id, `${file}: CHILD_RUN and CHILD.RUN_ID agree`);
    }
}
assert.deepEqual([...seen].sort(), [...run.properties.status.enum].sort(), 'every agents.run@1 status is exercised on a child');

// The waiting child names the approval, so the parent's card can answer it in place.
const waiting = fixture('valid', 'a-child-waiting-on-an-approval');
assert.match(waiting.child.waiting.approval, /^apr_/);
contracts.assertValid('agents.approval@1', {
    id: waiting.child.waiting.approval, run_id: waiting.child.run_id, step_seq: 7,
    what: waiting.child.waiting.what, options: [{ id: 'allow', label: 'Allow' }, { id: 'deny', label: 'Deny' }],
});
n++;

// A 1.3.0 child step (an id and words only) still validates.
const old = { ...fixture('valid', 'a-child-at-work') };
delete old.child;
check(old, true, 'a child step without CHILD');
check({ ...old, cost: { usd: 0.004 } }, true, 'without CHILD a child step may still carry its cost');

// Each broken shape fails where it is broken.
const broken = {
    'a-child-on-a-tool-step': '/kind',
    'a-child-step-with-its-own-cost': '/cost',
    'a-child-with-an-unknown-status': '/child/status',
    'a-waiting-child-without-a-reason': '/child',
    'a-child-waiting-on-an-approval-without-its-id': '/child/waiting',
    'a-done-child-without-an-end': '/child',
    'a-done-child-still-doing': '/child/doing',
    'a-running-child-with-an-end': '/child/ended_at',
    'a-running-child-with-a-reason-to-wait': '/child/waiting',
    'a-child-without-a-run-id': '/child',
};
for (const [name, at] of Object.entries(broken)) check(fixture('invalid', name), false, name, at);

// Every end status needs its end; no other status has one.
const done = fixture('valid', 'a-child-done-with-its-answer');
for (const status of ['done', 'failed', 'stopped']) {
    check({ ...done, child: { ...done.child, status } }, true, `${status} with an end`);
    check({ ...done, child: { ...done.child, status, ended_at: null } }, false, `${status} without an end`, '/child/ended_at');
}
for (const status of ['planning', 'running']) check({ ...done, child: { ...done.child, status } }, false, `${status} with an end`, '/child/ended_at');

// The generated TypeScript type has the field.
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const start = dts.indexOf('/** agents.step@1.4.0 (owner: actor) */');
assert.ok(start >= 0, 'generated TypeScript names version 1.4.0');
const block = dts.slice(start, dts.indexOf('\n}\n', start));
assert.match(block, /\n {2}child\?: \{/, 'generated TypeScript has child?: { … }');
assert.match(block, /\n {4}status: "planning" \| "running" \| "waiting" \| "done" \| "failed" \| "stopped";/, 'child.status is required and typed');
// CHILD.AGENT, CHILD.COST and CHILD.RESULT_SUMMARY are agents.run@1's own field types in both step types, and every
// type a child field names is declared (no dangling Agent or Cost).
assert.match(dts, /\nexport interface AgentsRun \{/, 'generated TypeScript declares AgentsRun');
const appendedAt = dts.indexOf('/** agents.step.appended@');
assert.ok(appendedAt >= 0, 'generated TypeScript has agents.step.appended');
for (const [label, typeBlock] of [['AgentsStep', block], ['AgentsStepAppendedPayload', dts.slice(appendedAt, dts.indexOf('\n}\n', appendedAt))]]) {
    const childBlock = typeBlock.slice(typeBlock.indexOf('\n  child?: {'));
    for (const [k, type] of [['agent', 'AgentsRun["agent"]'], ['cost', 'Exclude<AgentsRun["cost"], undefined>'], ['result_summary', 'Exclude<AgentsRun["result_summary"], undefined>']]) {
        assert.ok(childBlock.includes(`\n    ${k}?: ${type};`), `${label}: child.${k} is agents.run@1's ${k.toUpperCase()}`);
    }
    for (const name of [...childBlock.matchAll(/\n {4}\w+\?: ([A-Z]\w*)(?: \| null)?;/g)].map(m => m[1])) {
        assert.match(dts, new RegExp(`\\nexport (?:interface|type) ${name}\\b`), `${label}: child field type ${name} is declared`);
    }
}

console.log(`agents.step@1 1.4.0 child: ${n} checks passed`);
