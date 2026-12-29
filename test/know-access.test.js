'use strict';
// Know card permissions (plan 240): ai.know_card.read and ai.know_card.write, and knowAccess, the one check that keeps
// a card inside its person, project or organization limit for every reader and writer. Both grants are planned: no
// service lists them and no route serves them, so nothing changes in production.
const assert = require('assert');
const contracts = require('..');

const { knowAccess, capabilities, services } = contracts;
let checks = 0;
const eq = (actual, expected, msg) => { assert.deepStrictEqual(actual, expected, msg); checks++; };
const code = (r) => r.code;

// The grants: planned, first-party, owner- and project-scoped, not offered by AI yet.
for (const id of ['ai.know_card.read', 'ai.know_card.write']) {
    const c = capabilities.get(id);
    eq(Boolean(c), true, `${id} is registered`);
    eq([c.owner, c.status, c.visibility, c.resourceConstraints, c.quotaClass], ['ai', 'planned', 'first-party', ['owner', 'project'], 'ai-memory'], `${id}: planned, first-party, owner and project scoped`);
    eq(c.description.startsWith('PLANNED'), true, `${id} says first that it is planned`);
    eq(services.get('ai').capabilities.includes(id), false, `${id} is not offered by AI yet: nothing is enabled`);
}
eq(capabilities.get('ai.know_card.write').sensitive, true, 'a Know card write is sensitive (it changes or deletes memory)');

const card = (boundary, consent = { reviewed: true, reviewed_at: '2026-12-20T10:05:00.000Z', ai_read: true, ai_write: false }, by = 'person', id = 'kc-1') => ({
    format: 'openvibe.know-card@1', version: 1, id, revision: 2, text: 'Tests run one file at a time.', kind: 'project_rule',
    boundary, consent,
    provenance: { origin: 'imported', source: 'chatgpt', captured_at: '2026-12-19T08:00:00.000Z', last_write: { by, tool: 'openvibe.ai', at: '2026-12-20T10:05:00.000Z' } },
    updated_at: '2026-12-20T10:05:00.000Z',
});
const READ = { cap: ['ai.know_card.read'] };
const WRITE = { cap: ['ai.know_card.write'] };
const person = card({ level: 'person' });
const personal = card({ level: 'project', project: 'web' });
const project = card({ level: 'project', project: 'web', organization: 'acme' });
const org = card({ level: 'organization', organization: 'acme' });
const unreviewed = { reviewed: false, ai_read: false, ai_write: false };

// The grant itself: no grant, another grant, or no claims at all are refused; the family grant covers both.
eq(code(knowAccess.read(null, person, { for: 'owner', by: 'person' })), 'capability.denied', 'no claims: refused');
eq(code(knowAccess.read({ cap: ['ai.memory.read'] }, person, { for: 'owner', by: 'person' })), 'capability.denied', 'ai.memory.read does not read Know cards');
eq(code(knowAccess.read(WRITE, person, { for: 'owner', by: 'person' })), 'capability.denied', 'the write grant does not read');
eq(code(knowAccess.write(READ, null, person, { for: 'owner', by: 'person' })), 'capability.denied', 'the read grant does not write');
eq(knowAccess.read({ cap: ['ai.know_card.*'] }, person, { for: 'owner', by: 'person' }).allowed, true, 'ai.know_card.* reads');

// The person limit: only work for the owner, wherever it runs.
eq(knowAccess.read(READ, person, { for: 'owner', by: 'person' }).allowed, true, 'the owner reads their person card');
eq(knowAccess.read(READ, person, { for: 'owner', by: 'ai', project: 'web', organization: 'acme' }).allowed, true, "the owner's agent reads it in the owner's own work");
eq(code(knowAccess.read(READ, person, { for: 'member', by: 'person', project: 'web', organization: 'acme' })), 'know_card.outside_boundary', 'another member of the project never reads a person card');

// The project limit: that project, and the same organization or none.
eq(knowAccess.read(READ, personal, { for: 'owner', by: 'person', project: 'web' }).allowed, true, 'a personal project card in that personal project');
eq(code(knowAccess.read(READ, personal, { for: 'member', by: 'person', project: 'web', organization: 'acme' })), 'know_card.outside_boundary', "a personal project card never reaches organization acme's project of the same name");
eq(code(knowAccess.read(READ, personal, { for: 'owner', by: 'person', project: 'api' })), 'know_card.outside_boundary', 'another project is outside');
eq(knowAccess.read(READ, project, { for: 'member', by: 'person', project: 'web', organization: 'acme' }).allowed, true, 'a member of acme/web reads the acme/web card');
eq(code(knowAccess.read(READ, project, { for: 'member', by: 'person', project: 'web', organization: 'other' })), 'know_card.outside_boundary', 'the same project name in another organization is outside');
eq(code(knowAccess.read(READ, project, { for: 'owner', by: 'person', project: 'web' })), 'know_card.outside_boundary', 'the same project name outside any organization is outside');
eq(code(knowAccess.read(READ, project, { for: 'owner', by: 'person', organization: 'acme' })), 'know_card.outside_boundary', 'the organization alone is not the project');

// The organization limit: anywhere in that organization, nowhere else.
eq(knowAccess.read(READ, org, { for: 'member', by: 'person', project: 'api', organization: 'acme' }).allowed, true, 'any project of acme reads an acme card');
eq(knowAccess.read(READ, org, { for: 'member', by: 'tool', organization: 'acme' }).allowed, true, 'work in acme outside a project reads it');
eq(code(knowAccess.read(READ, org, { for: 'owner', by: 'person', organization: 'other' })), 'know_card.outside_boundary', 'another organization is outside');
eq(code(knowAccess.read(READ, org, { for: 'owner', by: 'person' })), 'know_card.outside_boundary', "the owner's own work outside acme is outside");

// AI reads only what the owner reviewed and allowed.
eq(code(knowAccess.read(READ, card({ level: 'person' }, unreviewed), { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'AI never reads an unreviewed card');
eq(code(knowAccess.read(READ, card({ level: 'person' }, { reviewed: true, reviewed_at: '2026-12-20T10:05:00.000Z', ai_read: false, ai_write: true }), { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'AI never reads a card with ai_read off');
eq(code(knowAccess.read(READ, card({ level: 'person' }, { reviewed: 'yes', ai_read: 'true' }), { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'a truthy string is not consent');
eq(knowAccess.read(READ, card({ level: 'person' }, unreviewed), { for: 'owner', by: 'person' }).allowed, true, 'the owner reads their unreviewed card to review it');
// Consent withdrawn between two reads: the next check, on the card as it is now, refuses.
const live = card({ level: 'person' });
eq(knowAccess.read(READ, live, { for: 'owner', by: 'ai' }).allowed, true, 'AI reads while ai_read is on');
live.consent = { ...live.consent, ai_read: false };
eq(code(knowAccess.read(READ, live, { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'and not once the owner turned it off');

// Any other shape is refused, never read as "no limit".
const bad = (c, w = { for: 'owner', by: 'person', project: 'web' }) => code(knowAccess.read(READ, c, w));
eq(bad(null), 'know_card.invalid', 'no card');
eq(bad(card(undefined)), 'know_card.invalid', 'no boundary');
eq(bad(card({ level: 'everyone' })), 'know_card.invalid', 'an unknown level');
eq(bad(card({ level: 'person', project: 'web' })), 'know_card.invalid', 'a person card naming a project');
eq(bad(card({ level: 'project' })), 'know_card.invalid', 'a project card without its project');
eq(bad(card({ level: 'project', project: '' })), 'know_card.invalid', 'an empty project');
eq(bad(card({ level: 'organization', organization: 'acme', project: 'web' })), 'know_card.invalid', 'an organization card naming a project');
eq(bad({ ...person, consent: undefined }), 'know_card.invalid', 'no consent');
eq(bad(org, { for: 'owner', by: 'person', org: 'acme' }), 'know_card.invalid', 'a misspelt work field is refused, not ignored');
eq(code(knowAccess.read(READ, person, undefined)), 'know_card.invalid', 'no work');
eq(code(knowAccess.write(WRITE, null, person, null)), 'know_card.invalid', 'no work for a write');
eq(bad(person, { by: 'person' }), 'know_card.invalid', 'work without for');
eq(bad(person, { for: 'owner', by: 'robot' }), 'know_card.invalid', 'an unknown actor');
eq(bad(personal, { for: 'owner', by: 'person', project: '' }), 'know_card.invalid', 'an empty work project');

// Writes: only for the owner, inside the limit on both sides, by the one who says they wrote it.
const W = (held, incoming, work) => knowAccess.write(WRITE, held, incoming, work);
eq(W(null, personal, { for: 'owner', by: 'person', project: 'web' }).allowed, true, 'the owner writes a new card in their project');
eq(code(W(project, project, { for: 'member', by: 'person', project: 'web', organization: 'acme' })), 'know_card.not_owner', 'another member never writes the card');
eq(code(W(null, org, { for: 'owner', by: 'person', project: 'web' })), 'know_card.outside_boundary', 'no card is written for an organization the work is not in');
eq(code(W(person, card({ level: 'organization', organization: 'acme' }), { for: 'owner', by: 'person' })), 'know_card.outside_boundary', 'a card cannot be moved outside the work');
eq(code(W(project, card({ level: 'person' }), { for: 'owner', by: 'person' })), 'know_card.outside_boundary', 'a held card outside the work cannot be overwritten');
eq(code(W(person, card({ level: 'person' }, undefined, 'person', 'kc-2'), { for: 'owner', by: 'person' })), 'know_card.unrelated', 'two different cards');
eq(code(W(null, null, { for: 'owner', by: 'person' })), 'know_card.invalid', 'nothing to write');
eq(code(W(null, card({ level: 'person' }, unreviewed, 'person'), { for: 'owner', by: 'ai' })), 'know_card.writer_mismatch', 'AI cannot sign its revision as the person');

// Deleting: only the person.
eq(W(person, null, { for: 'owner', by: 'person' }).allowed, true, 'the owner deletes their card');
eq(code(W(person, null, { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'AI never deletes a card');
eq(code(W(person, null, { for: 'owner', by: 'tool' })), 'know_card.ai_not_allowed', 'a tool never deletes a card');
eq(code(W(project, null, { for: 'owner', by: 'person', project: 'web' })), 'know_card.outside_boundary', 'a delete stays inside the limit');

// AI writes only where the owner allowed it, and never gives itself more.
const aiOn = { reviewed: true, reviewed_at: '2026-12-20T10:05:00.000Z', ai_read: true, ai_write: true };
const suggestion = (consent, by = 'ai') => card({ level: 'person' }, consent, by);
eq(code(W(person, suggestion(unreviewed), { for: 'owner', by: 'ai' })), 'know_card.ai_not_allowed', 'AI cannot change a card with ai_write off');
eq(W(card({ level: 'person' }, aiOn), suggestion({ reviewed: false, ai_read: false, ai_write: true }), { for: 'owner', by: 'ai' }).allowed, true, 'AI proposes a revision where ai_write is on; it lands unreviewed');
eq(code(W(card({ level: 'person' }, aiOn), suggestion(aiOn), { for: 'owner', by: 'ai' })), 'know_card.consent_changed', 'AI cannot mark its own revision reviewed');
eq(W(null, suggestion(unreviewed), { for: 'owner', by: 'ai' }).allowed, true, 'AI suggests a new card, unreviewed with nothing allowed');
eq(code(W(null, suggestion({ reviewed: false, ai_read: false, ai_write: true }), { for: 'owner', by: 'ai' })), 'know_card.consent_changed', 'AI cannot allow itself to write its new card');
eq(code(W(null, suggestion({ reviewed: false, ai_read: false }), { for: 'owner', by: 'ai' })), 'know_card.consent_changed', 'a missing ai_write is not "off" for AI');

// A tool copies consent exactly; an import arrives unreviewed. The person changes consent freely.
eq(W(person, card({ level: 'person' }, undefined, 'tool'), { for: 'owner', by: 'tool' }).allowed, true, 'a tool copies a reviewed card unchanged');
eq(code(W(card({ level: 'person' }, unreviewed), card({ level: 'person' }, { ...unreviewed, ai_write: true }, 'tool'), { for: 'owner', by: 'tool' })), 'know_card.consent_changed', 'a tool cannot turn on ai_write');
eq(code(W(null, card({ level: 'person' }, undefined, 'tool'), { for: 'owner', by: 'tool' })), 'know_card.consent_changed', 'an imported card cannot arrive already reviewed');
eq(W(null, card({ level: 'person' }, unreviewed, 'tool'), { for: 'owner', by: 'tool' }).allowed, true, 'an import arrives unreviewed');
eq(W(card({ level: 'person' }, unreviewed), card({ level: 'person' }, aiOn), { for: 'owner', by: 'person' }).allowed, true, 'the owner reviews a card and allows AI');

console.log(`know-access: ${checks} checks passed (ai.know_card.read and ai.know_card.write are planned; the person, project and organization limits hold)`);
