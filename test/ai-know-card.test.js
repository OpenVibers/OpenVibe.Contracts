'use strict';
// ai.know-card@1 (plan 240): the open, portable memory card. The schema carries the shapes; this file holds the rules a
// card must keep for its owner: where it came from, how far it may travel (person, project, organization), that AI
// reads only what the owner reviewed and allowed, that an AI write lands unreviewed, and that a card carries no one's
// identity and no absolute path.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const ID = 'ai.know-card@1';
const fx = (kind, f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/ai.know-card', kind, f), 'utf8'));
const valid = (doc) => c.validate(ID, doc).valid;
const clone = (o) => JSON.parse(JSON.stringify(o));

const entry = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8')).contracts.find((e) => e.id === 'ai.know-card');
assert.ok(entry, 'ai.know-card is in the catalog');
assert.strictEqual(entry.visibility, 'public', 'an open schema any tool may read');
assert.strictEqual(entry.owner, 'ai');

for (const f of fs.readdirSync(path.join(ROOT, 'fixtures/ai.know-card/valid'))) assert.ok(valid(fx('valid', f)), `valid/${f}`);
for (const f of fs.readdirSync(path.join(ROOT, 'fixtures/ai.know-card/invalid'))) assert.ok(!valid(fx('invalid', f)), `invalid/${f}`);

const card = fx('valid', 'imported-project.json');
const suggested = fx('valid', 'ai-suggested.json');

// One list of kinds with the memory store, so a card imports into it and exports from it unchanged.
const schema = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/ai', f), 'utf8'));
assert.deepStrictEqual(schema('know-card.v1.json').properties.kind.enum, schema('memory-item.v1.json').properties.kind.enum);
assert.deepStrictEqual(schema('know-card.v1.json').properties.kind.enum, schema('memory-export.v1.json').properties.items.items.properties.kind.enum);

// Boundary: person, project (optionally in an organization) or organization; nothing else, and only slugs.
const withBoundary = (boundary) => ({ ...clone(card), boundary });
assert.ok(valid(withBoundary({ level: 'person' })));
assert.ok(valid(withBoundary({ level: 'project', project: 'live' })));
assert.ok(valid(withBoundary({ level: 'project', project: 'live', organization: 'openvibe' })));
assert.ok(valid(withBoundary({ level: 'organization', organization: 'openvibe' })));
for (const bad of [
    {}, { level: 'everyone' }, { level: 'person', project: 'live' }, { level: 'project' },
    { level: 'organization' }, { level: 'organization', organization: 'openvibe', project: 'live' },
    { level: 'project', project: '/srv/live' }, { level: 'project', project: 'Live' },
    { level: 'organization', organization: 'usr_01JF8Z3Q6W2X4Y5Z6A7B8C9D0E' },
]) assert.ok(!valid(withBoundary(bad)), `boundary ${JSON.stringify(bad)} is refused`);

// Consent: AI reads only a card the owner reviewed and allowed; reviewed_at belongs to a review only.
const withConsent = (consent) => ({ ...clone(card), consent });
assert.ok(valid(withConsent({ reviewed: true, reviewed_at: card.updated_at, ai_read: false, ai_write: false })));
assert.ok(valid(withConsent({ reviewed: false, ai_read: false, ai_write: false })));
assert.ok(!valid(withConsent({ reviewed: false, ai_read: true, ai_write: false })), 'AI never reads an unreviewed card');
assert.ok(!valid(withConsent({ reviewed: true, ai_read: true, ai_write: false })), 'a review says when');
assert.ok(!valid(withConsent({ reviewed: false, reviewed_at: card.updated_at, ai_read: false, ai_write: false })));
assert.ok(!valid(withConsent({ reviewed: true, reviewed_at: card.updated_at, ai_read: true })), 'ai_write is said, not assumed');
assert.ok(!valid(withConsent({ reviewed: true, reviewed_at: card.updated_at, ai_read: true, ai_write: false, share: 'everyone' })));

// An AI write lands unreviewed; the owner accepting it is a person's write with a review.
const aiWrote = clone(card);
aiWrote.provenance.last_write = { by: 'ai', tool: 'openvibe.ai', at: '2026-12-22T08:00:00.000Z' };
assert.ok(!valid(aiWrote), 'a card AI wrote last cannot say it was reviewed');
aiWrote.consent = { reviewed: false, ai_read: false, ai_write: true };
assert.ok(valid(aiWrote));
const accepted = clone(suggested);
accepted.revision = 2;
accepted.provenance.last_write = { by: 'person', tool: 'openvibe.ai', at: '2026-12-22T09:00:00.000Z' };
accepted.consent = { reviewed: true, reviewed_at: '2026-12-22T09:00:00.000Z', ai_read: true, ai_write: true };
assert.ok(valid(accepted), 'the owner accepts an AI suggestion');

// A review covers only what was written before it: a later write by anyone leaves the card unreviewed, so AI never
// reads a revision the owner did not see. Instants compare, not strings, so an offset is the same moment.
const withTimes = (reviewedAt, lastWriteAt, by = 'person') => {
    const x = clone(card);
    x.consent = { reviewed: true, reviewed_at: reviewedAt, ai_read: true, ai_write: false };
    x.provenance.last_write = { by, tool: 'openvibe.ai', at: lastWriteAt };
    x.updated_at = lastWriteAt;
    return x;
};
for (const by of ['person', 'tool']) {
    assert.ok(!valid(withTimes('2020-01-01T00:00:00.000Z', '2026-12-22T08:00:00.000Z', by)), `a ${by} write after the review is unreviewed`);
    assert.ok(!valid(withTimes('2026-12-22T07:59:59.999Z', '2026-12-22T08:00:00.000Z', by)), `one millisecond stale (${by})`);
}
assert.ok(!valid(withTimes('2026-12-22T09:00:00.000+02:00', '2026-12-22T08:00:00.000Z')), 'an offset review at 07:00Z is earlier');
assert.ok(valid(withTimes('2026-12-22T08:00:00.000Z', '2026-12-22T08:00:00.000Z')), 'a review at the write covers it');
assert.ok(valid(withTimes('2026-12-22T10:00:00.000+02:00', '2026-12-22T08:00:00.000Z')), 'the same instant with an offset');
assert.ok(valid(withTimes('2026-12-23T08:00:00.000Z', '2026-12-22T08:00:00.000Z')), 'a review after the write covers it');
// Past the millisecond too: Python writes microseconds, and a review 0.8 ms before the write does not cover it.
assert.ok(!valid(withTimes('2026-12-22T08:00:00.0001Z', '2026-12-22T08:00:00.0009Z')), 'a review sub-millisecond before the write');
assert.ok(!valid(withTimes('2026-12-22T08:00:00.123Z', '2026-12-22T08:00:00.123456+00:00')), 'microseconds after the review');
assert.ok(valid(withTimes('2026-12-22T08:00:00.1234561Z', '2026-12-22T08:00:00.123456Z')), 'a review later in the seventh digit');
assert.ok(valid(withTimes('2026-12-22T08:00:00.5Z', '2026-12-22T08:00:00.500000Z')), 'trailing zeros are the same instant');
assert.ok(valid(withTimes('2026-12-22T10:00:00.0009+02:00', '2026-12-22T08:00:00.0001Z')), 'an offset with a fraction');
const stale = c.validate(ID, fx('invalid', 'review-before-last-write.json'));
assert.deepStrictEqual(stale.errors, [{ path: '/consent/reviewed_at', message: 'must not be earlier than provenance.last_write.at' }]);
assert.throws(() => c.assertValid(ID, fx('invalid', 'review-before-last-write.json')), (e) => e.code === 'contract.invalid');

// Provenance: origin, source, when, and who wrote last are all required.
for (const key of ['origin', 'source', 'captured_at', 'last_write']) {
    const bad = clone(card); delete bad.provenance[key];
    assert.ok(!valid(bad), `provenance.${key} is required`);
}
for (const key of ['format', 'version', 'id', 'revision', 'text', 'kind', 'boundary', 'consent', 'provenance', 'updated_at']) {
    const bad = clone(card); delete bad[key];
    assert.ok(!valid(bad), `${key} is required`);
}
assert.ok(!valid({ ...clone(card), revision: 0 }));
// A revision every JSON reader holds exactly: past 2^53 - 1 raising it by one gives the same number, so an honest write
// would read as a conflict (or 'same') for ever.
assert.ok(valid({ ...clone(card), revision: Number.MAX_SAFE_INTEGER }));
assert.ok(!valid({ ...clone(card), revision: Number.MAX_SAFE_INTEGER + 1 }), 'revision 2^53 is refused');
assert.ok(!valid({ ...clone(card), revision: 1e300 }));
assert.ok(!valid(JSON.parse(JSON.stringify(card).replace('"revision":2', '"revision":9007199254740993'))), 'a revision JSON cannot hold');
assert.ok(!valid({ ...clone(card), format: 'openvibe.memory-export@1' }));

// No identity travels with a card: no owner, user or email field, and an id is never an email.
for (const key of ['owner', 'user', 'email', 'tenant']) {
    assert.ok(!valid({ ...clone(card), [key]: 'user:usr_01JF8Z3Q6W2X4Y5Z6A7B8C9D0E' }), `no ${key} on a card`);
    const bad = clone(card); bad.provenance[key] = 'someone';
    assert.ok(!valid(bad), `no ${key} in provenance`);
}
assert.ok(!valid({ ...clone(card), id: 'someone@example.com' }), 'a card id is never an email');

// Nor in the names of where it came from and who wrote it: source and last_write.tool are adapter or tool names, never
// an email or an account id; ordinary tool names still pass.
for (const name of ['someone@example.com', 'usr_01JF8Z3Q6W2X4Y5Z6A7B8C9D0E', 'cursor:USR_01jf8z3q6w2x4y5z6a7b8c9d0e', 'mail\n@x', 'chatgpt-gst_x']) {
    const bySource = clone(card); bySource.provenance.source = name;
    assert.ok(!valid(bySource), `source ${JSON.stringify(name)} is refused`);
    const byTool = clone(card); byTool.provenance.last_write.tool = name;
    assert.ok(!valid(byTool), `last_write.tool ${JSON.stringify(name)} is refused`);
}
for (const name of ['chatgpt', 'claude-code', 'openvibe.ai', 'Claude Code', 'mem0', 'apps', 'user']) {
    const x = clone(card); x.provenance.source = name; x.provenance.last_write.tool = name;
    assert.ok(valid(x), `tool name ${name} passes`);
}

// Nor an account id, in any case and in any part: every subject id prefix ids.js issues is refused as a card id and as
// a project or organization slug. An ordinary id or slug that merely contains the letters still passes.
const subjectPrefixes = c.ids.SUBJECT_TYPES.map((t) => c.ids.PREFIX[t]).filter(Boolean);
assert.deepStrictEqual(subjectPrefixes.sort(), ['agt', 'app', 'gst', 'mod', 'usr']);
for (const type of c.ids.SUBJECT_TYPES.filter((t) => c.ids.PREFIX[t])) {
    const upper = c.ids.newId(type);
    const lower = upper.toLowerCase();
    for (const id of [upper, lower, `user:${upper}`, `kc.${lower}`, `kc-${upper}`, `${upper.slice(0, 1)}${upper.slice(1, 3).toLowerCase()}_x`]) {
        assert.ok(!valid({ ...clone(card), id }), `card id ${id} is never an account id`);
    }
    for (const slug of [lower, `team.${lower}`, `team-${lower}`]) {
        assert.ok(!valid(withBoundary({ level: 'organization', organization: slug })), `organization ${slug} is never an account id`);
        assert.ok(!valid(withBoundary({ level: 'project', project: slug })), `project ${slug} is never an account id`);
        assert.ok(!valid(withBoundary({ level: 'project', project: 'live', organization: slug })), `project organization ${slug}`);
    }
}
for (const id of ['user-notes', 'mods', 'kc-usr', 'app:style', 'agent_rules', 'usr']) assert.ok(valid({ ...clone(card), id }), `card id ${id} passes`);
for (const slug of ['app', 'apps', 'modding', 'usr-docs', 'team_app']) assert.ok(valid(withBoundary({ level: 'organization', organization: slug })), `slug ${slug} passes`);

// Two copies of one card: the rule lives in knowCard.compare, so no reader decides it alone. Same id and revision with
// different content is a conflict, a lower revision is stale, and neither ever overwrites.
const { compare } = c.knowCard;
const next = clone(card); next.revision = 3;
const rival = clone(card); rival.text = 'Tests run with npm test.';
const reverseKeys = (o) => (o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).reverse().map((k) => [k, reverseKeys(o[k])])) : o);
const reordered = reverseKeys(card);
assert.notStrictEqual(JSON.stringify(reordered), JSON.stringify(card));
assert.strictEqual(compare(card, clone(card)), 'same');
assert.strictEqual(compare(card, reordered), 'same', 'key order is not content');
assert.strictEqual(compare(card, rival), 'conflict', 'same id and revision, two texts');
assert.strictEqual(compare(rival, card), 'conflict');
for (const change of [(x) => { x.kind = 'fact'; }, (x) => { x.consent.ai_read = false; }, (x) => { x.boundary = { level: 'person' }; }, (x) => { x.updated_at = '2026-12-20T10:06:00.000Z'; }]) {
    const x = clone(card); change(x);
    assert.ok(valid(x));
    assert.strictEqual(compare(card, x), 'conflict', 'any other content under the same revision is a conflict');
}
assert.strictEqual(compare(card, next), 'newer');
assert.strictEqual(compare(next, card), 'older', 'a stale write never overwrites');
assert.strictEqual(compare(card, suggested), 'unrelated');

// AI writes only what the owner allowed: a higher revision AI wrote is never 'newer' when the held copy says
// ai_write false, nor when it moves the boundary (a person's memory pushed out to the organization). The owner sees
// both and picks. A person may still raise the revision either way, and an allowed AI write inside the boundary is newer.
const heldNoAi = clone(card); heldNoAi.consent.ai_write = false;
const aiNext = (held, change = () => {}) => {
    const x = clone(held); x.revision = held.revision + 1; x.text = 'AI rewrote this.';
    x.consent = { reviewed: false, ai_read: false, ai_write: true };
    x.provenance.last_write = { by: 'ai', tool: 'openvibe.ai', at: '2026-12-22T08:00:00.000Z' };
    x.updated_at = '2026-12-22T08:00:00.000Z';
    change(x);
    assert.ok(valid(x));
    return x;
};
assert.strictEqual(compare(heldNoAi, aiNext(heldNoAi)), 'conflict', 'AI wrote a card that does not allow ai_write');
assert.strictEqual(compare(heldNoAi, aiNext(heldNoAi, (x) => { x.revision = 9; })), 'conflict', 'however high the revision');
const unreviewedNoAi = clone(suggested); unreviewedNoAi.consent.ai_write = false;
assert.strictEqual(compare(unreviewedNoAi, aiNext(unreviewedNoAi)), 'conflict', 'an unreviewed card can refuse AI writes too');
const heldAi = clone(card); heldAi.consent.ai_write = true;
assert.strictEqual(compare(heldAi, aiNext(heldAi)), 'newer', 'an allowed AI write inside the boundary is newer');
assert.strictEqual(compare(suggested, aiNext(suggested)), 'newer');
for (const boundary of [{ level: 'organization', organization: 'openvibe' }, { level: 'project', project: 'other', organization: 'openvibe' }, { level: 'person' }]) {
    assert.strictEqual(compare(heldAi, aiNext(heldAi, (x) => { x.boundary = boundary; })), 'conflict', `AI never moves the boundary to ${JSON.stringify(boundary)}`);
}
assert.strictEqual(compare(suggested, aiNext(suggested, (x) => { x.boundary = { level: 'organization', organization: 'openvibe' }; })), 'conflict', 'not even on a card AI may write');
const personNext = clone(heldNoAi); personNext.revision += 1; personNext.boundary = { level: 'person' };
personNext.provenance.last_write = { by: 'person', tool: 'openvibe.ai', at: '2026-12-22T08:00:00.000Z' };
personNext.consent.reviewed_at = '2026-12-22T08:00:00.000Z';
assert.strictEqual(compare(heldNoAi, personNext), 'newer', 'the owner changes the boundary of a card AI may not write');
assert.throws(() => compare(card, fx('invalid', 'review-before-last-write.json')), (e) => e.code === 'contract.invalid');
assert.throws(() => compare(fx('invalid', 'account-id.json'), card), (e) => e.code === 'contract.invalid');

// Paths stay relative to the root the owner chose: never absolute, a home folder, a drive or above the root.
const withPath = (p) => { const x = clone(suggested); x.provenance.source_ref.path = p; return x; };
for (const p of ['notes/rules.md', '.cursor/rules/style.md', 'a..b/c.md', 'notes:2026.md', 'docs/file:x.md', '100%.md', 'price$.md']) assert.ok(valid(withPath(p)), `path ${p}`);
for (const p of ['/etc/passwd', '~/notes.md', 'C:\\notes.md', '../secrets.md', 'docs/../../x.md', '\\\\server\\share',
    'file:///home/someone/notes.md', 'FILE:///etc/passwd', 'file:/etc/passwd', 'vscode-remote://host/home/x.md', 'smb:\\\\server\\x',
    '$HOME/notes.md', '${HOME}/notes.md', '%USERPROFILE%\\notes.md', '%HOMEPATH%/notes.md',
    // A special URL scheme needs no slashes: new URL('file:etc/passwd') and fileURLToPath read it as /etc/passwd.
    'file:etc/passwd', 'FILE:C:/Users/someone/x.md', 'file:~/notes.md', 'http:host/x.md', 'HTTPS:host/x.md', 'ftp:host/x', 'ws:host', 'wss:host']) {
    assert.ok(!valid(withPath(p)), `path ${p} is refused`);
}

// The generated types publish the card, with the boundary as a union keyed on level.
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
const at = dts.indexOf('ai.know-card@1.0.0');
assert.ok(at >= 0, 'the generated types include ai.know-card@1');
const block = dts.slice(at, dts.indexOf('/** ', dts.indexOf('export ', at) + 1));
assert.match(block, /export (interface|type) AiKnowCard\b/);
for (const level of ['person', 'project', 'organization']) assert.ok(block.includes(`level: "${level}"`), `boundary level ${level} is typed`);

console.log('ai.know-card@1: provenance, person/project/organization boundaries, reviewed AI consent, no identity');
