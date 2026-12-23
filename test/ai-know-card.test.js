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
assert.ok(!valid({ ...clone(card), format: 'openvibe.memory-export@1' }));

// No identity travels with a card: no owner, user or email field, and an id is never an email.
for (const key of ['owner', 'user', 'email', 'tenant']) {
    assert.ok(!valid({ ...clone(card), [key]: 'user:usr_01JF8Z3Q6W2X4Y5Z6A7B8C9D0E' }), `no ${key} on a card`);
    const bad = clone(card); bad.provenance[key] = 'someone';
    assert.ok(!valid(bad), `no ${key} in provenance`);
}
assert.ok(!valid({ ...clone(card), id: 'someone@example.com' }), 'a card id is never an email');

// Paths stay relative to the root the owner chose: never absolute, a home folder, a drive or above the root.
const withPath = (p) => { const x = clone(suggested); x.provenance.source_ref.path = p; return x; };
for (const p of ['notes/rules.md', '.cursor/rules/style.md', 'a..b/c.md']) assert.ok(valid(withPath(p)), `path ${p}`);
for (const p of ['/etc/passwd', '~/notes.md', 'C:\\notes.md', '../secrets.md', 'docs/../../x.md', '\\\\server\\share']) {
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
