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

// Chat's vibe-coding card (OpenVibe.Chat public/web/feed-view.js) builds its rows with entryOf, copied here verbatim:
// every step carries arg (empty when the tool sent no preview), and a feed's owner may show up to 1200 characters
// (max_tool_chars, max_thinking_chars), 1320 at the deep depth, of a summary Chat stores at 2000. Every row it makes
// is valid. Then the rule OVFeed.add merges by: a step that repeats the one before it adds to its count, keeps the
// first id and moves at.
var WHO = { thinking: 'Thinking', 'file.change': 'File', 'file.save': 'File', 'session.status': 'Session' };
function entryOf(e) {
    return { id: e.eventId, at: e.occurredAt, who: e.eventType === 'tool.call' ? (e.tool && e.tool.name) || 'Tool' : WHO[e.eventType] || 'Step',
      what: e.summary || '', arg: (e.tool && e.tool.argumentsPreview) || '', count: 1 };
}
const deep = 'x'.repeat(1319) + '…';
const steps = [
    { eventId: 'e1', occurredAt: '2026-12-22T21:05:00Z', eventType: 'tool.call', summary: 'Read a file', tool: { name: 'read_file', argumentsPreview: 'a.js' } },
    { eventId: 'e2', occurredAt: '2026-12-22T21:05:01Z', eventType: 'tool.call', summary: 'Read a file', tool: { name: 'read_file', argumentsPreview: 'b.js' } },
    { eventId: 'e3', occurredAt: '2026-12-22T21:05:02Z', eventType: 'thinking', summary: '' },
    { eventId: 'e4', occurredAt: '2026-12-22T21:05:03Z', eventType: 'tool.call', summary: deep, tool: { name: 'run_in_terminal', argumentsPreview: deep } },
    { eventId: 'e5', occurredAt: '2026-12-22T21:05:04Z', eventType: 'thinking', summary: 's'.repeat(2000) },
];
const rows = [];
for (const s of steps) {
    const entry = entryOf(s);
    const top = rows[rows.length - 1];
    if (top && top.who === entry.who && top.what === entry.what) { top.count += 1; top.at = entry.at; } else rows.push(entry);
}
assert.deepEqual(rows.map(r => [r.id, r.count, r.at]), [['e1', 2, '2026-12-22T21:05:01Z'], ['e3', 1, '2026-12-22T21:05:02Z'], ['e4', 1, '2026-12-22T21:05:03Z'], ['e5', 1, '2026-12-22T21:05:04Z']]);
assert.equal(rows[1].arg, '', 'a step without a preview carries an empty arg');
for (const row of rows) check(JSON.parse(JSON.stringify(row)), true, `Chat row ${row.id}`);

// Bounds.
check(withField({ count: 1000000 }), true, 'a million repeats');
for (const [patch, path] of [
    [{ count: 1.5 }, '/count'],
    [{ count: 1000001 }, '/count'],
    [{ count: '3' }, '/count'],
    [{ id: '' }, '/id'],
    [{ who: '' }, '/who'],
    [{ who: 'a'.repeat(81) }, '/who'],
    [{ what: 'a'.repeat(2001) }, '/what'],
    [{ what: null }, '/what'],
    [{ arg: 'a'.repeat(2001) }, '/arg'],
    [{ detail: 'x' }, ''],
    [{ icon: 'Robot Arm' }, '/icon'],
    [{ icon: '<b>' }, '/icon'],
    [{ tone: 'loud' }, '/tone'],
    [{ at: '2026-12-22' }, '/at'],
]) check(withField(patch), false, `refuses ${JSON.stringify(patch).slice(0, 60)}`, path);
check(withField({ what: 'a'.repeat(2000), who: 'a'.repeat(80), arg: 'a'.repeat(2000), icon: 'arm-left', tone: 'muted' }), true, 'longest text');

// Read-only: nothing that could ask for an action or a grant fits in an entry.
for (const key of ['action', 'command', 'control', 'capability', 'grant', 'html']) {
    check(withField({ [key]: 'x' }), false, `no ${key} field`, '');
}

console.log(`common.activity-entry@1: ${cases} validation cases passed`);
