'use strict';
// common.activity-entry@1: the one feed entry Bot's robot activity and Chat's vibe-coding steps share (plan new 180).
const assert = require('node:assert/strict');
const { validate } = require('..');
const ref = 'common.activity-entry@1';
let cases = 0;

function check(value, valid, label, path) {
    const result = validate(ref, value);
    assert.equal(result.valid, valid, `${label}: ${JSON.stringify(result.errors)}`);
    if (path) assert.ok(result.errors.some(error => error.path === path), `${label}: names ${path} in ${JSON.stringify(result.errors)}`);
    cases++;
}
const base = () => ({ id: 'act_1', at: '2026-12-22T21:04:17Z', who: 'sam', what: 'turned the arm left' });
const withField = (patch) => Object.assign(base(), patch);

// The fixtures: a robot's merged repeat, a vibe-coding step and the smallest entry pass; the rest fail.
check(require('../fixtures/common.activity-entry/valid/robot-repeat.json'), true, 'robot repeat');
check(require('../fixtures/common.activity-entry/valid/vibe-step.json'), true, 'vibe-coding step');
check(require('../fixtures/common.activity-entry/valid/minimal.json'), true, 'id, at, who, what only');
check(require('../fixtures/common.activity-entry/invalid/zero-count.json'), false, 'count 0', '/count');
check(require('../fixtures/common.activity-entry/invalid/carries-a-command.json'), false, 'a command field', '');
check(require('../fixtures/common.activity-entry/invalid/no-who.json'), false, 'no who', '');
check(require('../fixtures/common.activity-entry/invalid/not-a-time.json'), false, 'at is not a time', '/at');

// Chat's vibe-coding card (public/web/feed-view.js) builds its rows like this; the same rule OVFeed.add merges by:
// a step that repeats the one before it adds to its count, keeps the first id and moves at. Every row it makes is valid.
const steps = [
    { eventId: 'e1', occurredAt: '2026-12-22T21:05:00Z', who: 'read_file', what: 'Read a file', detail: 'a.js' },
    { eventId: 'e2', occurredAt: '2026-12-22T21:05:01Z', who: 'read_file', what: 'Read a file', detail: 'b.js' },
    { eventId: 'e3', occurredAt: '2026-12-22T21:05:02Z', who: 'Thinking', what: '' },
];
const rows = [];
for (const s of steps) {
    const entry = { id: s.eventId, at: s.occurredAt, who: s.who, what: s.what, count: 1 };
    if (s.detail) entry.detail = s.detail;
    const top = rows[rows.length - 1];
    if (top && top.who === entry.who && top.what === entry.what) { top.count += 1; top.at = entry.at; } else rows.push(entry);
}
assert.deepEqual(rows.map(r => [r.id, r.count, r.at]), [['e1', 2, '2026-12-22T21:05:01Z'], ['e3', 1, '2026-12-22T21:05:02Z']]);
for (const row of rows) check(JSON.parse(JSON.stringify(row)), true, `merged row ${row.id}`);

// Bounds.
check(withField({ count: 1000000 }), true, 'a million repeats');
for (const [patch, path] of [
    [{ count: 1.5 }, '/count'],
    [{ count: 1000001 }, '/count'],
    [{ count: '3' }, '/count'],
    [{ id: '' }, '/id'],
    [{ who: '' }, '/who'],
    [{ who: 'a'.repeat(81) }, '/who'],
    [{ what: 'a'.repeat(281) }, '/what'],
    [{ what: null }, '/what'],
    [{ detail: 'a'.repeat(201) }, '/detail'],
    [{ icon: 'Robot Arm' }, '/icon'],
    [{ icon: '<b>' }, '/icon'],
    [{ tone: 'loud' }, '/tone'],
    [{ at: '2026-12-22' }, '/at'],
]) check(withField(patch), false, `refuses ${JSON.stringify(patch).slice(0, 60)}`, path);
check(withField({ what: 'a'.repeat(280), who: 'a'.repeat(80), detail: 'a'.repeat(200), icon: 'arm-left', tone: 'muted' }), true, 'longest text');

// Read-only: nothing that could ask for an action or a grant fits in an entry.
for (const key of ['action', 'command', 'control', 'capability', 'grant', 'html']) {
    check(withField({ [key]: 'x' }), false, `no ${key} field`, '');
}

console.log(`common.activity-entry@1: ${cases} validation cases passed`);
