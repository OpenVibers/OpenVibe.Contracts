'use strict';
// Plan 273: a person pins a coding task or puts it away. GET /api/v1/tasks/:id (codes.task@2) and
// GET /api/v1/me/tasks (codes.task-summary@1) carry pinned_at and archived_at, so a caller can show the
// choice and the Dock can list the archive (?archived=1). Both are optional: an answer from a Codes that
// predates them stays valid. A task is never pinned and archived at once.

const assert = require('node:assert/strict');
const { validate, resolve } = require('..');

const fx = (id, kind, f) => require(`../fixtures/${id}/${kind}/${f}`);
const at = '2026-12-23T10:00:00.000Z';
const later = '2026-12-23T11:00:00.000Z';

const cases = [
    ['codes.task@2', fx('codes.task', 'valid', 'queued.json'), '2.2.0'],
    ['codes.task-summary@1', fx('codes.task-summary', 'valid', 'running.json'), '1.2.0'],
];

for (const [ref, before, version] of cases) {
    const ok = (value, what) => {
        const r = validate(ref, value);
        assert.equal(r.valid, true, `${ref} ${what}: ${JSON.stringify(r.errors)}`);
    };
    const refused = (value, what) => assert.equal(validate(ref, value).valid, false, `${ref} refuses ${what}`);

    // The fields came in at this version; a later minor (codes.task@2 2.3.0 adds hosted) still carries them.
    const [ma, mi] = resolve(ref).version.split('.').map(Number);
    const [wa, wi] = version.split('.').map(Number);
    assert.ok(ma === wa && mi >= wi, `${ref} is ${version} or a later minor, not ${resolve(ref).version}`);
    ok(before, 'an answer from before the fields');
    ok({ ...before, pinned_at: at }, 'a pinned task');
    ok({ ...before, archived_at: at }, 'an archived task');
    ok({ ...before, pinned_at: at, archived_at: null }, 'a pinned task with archived_at null');
    ok({ ...before, pinned_at: null, archived_at: later }, 'an archived task with pinned_at null');
    ok({ ...before, pinned_at: null, archived_at: null }, 'a task neither pinned nor archived');

    refused({ ...before, pinned_at: at, archived_at: later }, 'a task pinned and archived at once');
    refused({ ...before, pinned_at: 'yesterday' }, 'a pin that is not a time');
    refused({ ...before, archived_at: true }, 'archived as a flag instead of a time');
    refused({ ...before, pinned: true }, 'a field named pinned');
}

const summary = fx('codes.task-summary', 'valid', 'archived.json');
assert.equal(validate('codes.task-summary@1', summary).valid, true, 'the archived summary fixture is valid');
assert.equal(validate('codes.task-summary@1', fx('codes.task-summary', 'invalid', 'pinned-and-archived.json')).valid, false);
assert.equal(validate('codes.task@2', fx('codes.task', 'invalid', 'pinned-and-archived.json')).valid, false);

console.log('codes.task@2 2.2.0 and codes.task-summary@1 1.2.0: pinned_at and archived_at, optional, never both');
