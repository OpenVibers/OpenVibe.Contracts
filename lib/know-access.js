'use strict';
/**
 * Who may read and write a Know card (ai.know-card, plan 240): the one decision for every service and tool, so the
 * person, project and organization limits mean the same thing everywhere.
 *
 *   knowAccess.read(claims, card, work)
 *   knowAccess.write(claims, held, incoming, work)   held: the stored copy, or null for a new card
 *                                                    incoming: the new revision, or null to delete held
 *
 * claims: the caller's token claims (`cap`), checked with capabilities.check for ai.know_card.read or
 * ai.know_card.write. work: what the caller is doing right now, filled in by the service from its own records (the
 * token, the run, the project it runs in), never from the card, and built again before every read and every write:
 *
 *   for           'owner' (the card's owner, or an agent acting on_behalf_of them) | 'member' (anyone else)
 *   by            'person' | 'ai' | 'tool' (a tool that copies cards without changing them)
 *   project       the project slug the work runs in, when it runs in one
 *   organization  the organization slug, when it belongs to one
 *
 * The limits (card.boundary):
 *   person        only work for the owner
 *   project       only work in that project, and in the same organization (none when the card names none: a
 *                 personal project "web" is not organization A's "web")
 *   organization  only work in that organization
 * AI reads a card only when the owner reviewed it and allowed ai_read. Only work for the owner writes. AI changes a
 * held card only when it allows ai_write; only the person reviews a card, changes its ai_read or ai_write, or deletes
 * it (a new card from AI or a tool arrives unreviewed with nothing allowed). Whether a new revision replaces the held copy
 * (revision, conflicts, a moved boundary) is not decided here: that is the card's own revision rule.
 *
 * Returns { allowed, code, reason }. A refusal's code is stable: capability.unknown | capability.denied |
 * know_card.invalid (a card or the work in any other shape: refused, never read as "no limit") |
 * know_card.outside_boundary | know_card.ai_not_allowed | know_card.not_owner | know_card.writer_mismatch |
 * know_card.consent_changed | know_card.unrelated.
 */
const capabilities = require('./capabilities');

const WORK_KEYS = new Set(['for', 'by', 'project', 'organization']);
const BOUNDARY_KEYS = { person: [], project: ['project', 'organization'], organization: ['organization'] };
const BOUNDARY_NEEDS = { person: [], project: ['project'], organization: ['organization'] };

const allow = () => ({ allowed: true, code: null, reason: null });
const deny = (code, reason) => ({ allowed: false, code, reason });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isName = (v) => typeof v === 'string' && v.length > 0;

/** The work's shape, or a reason it is refused. An unknown key (a typo such as `org`) is refused, not ignored. */
function workProblem(work) {
    if (!isObject(work)) return 'work is missing';
    for (const k of Object.keys(work)) if (!WORK_KEYS.has(k)) return `work has an unknown field ${k}`;
    if (work.for !== 'owner' && work.for !== 'member') return 'work.for must be owner or member';
    if (!['person', 'ai', 'tool'].includes(work.by)) return 'work.by must be person, ai or tool';
    for (const k of ['project', 'organization']) if (k in work && !isName(work[k])) return `work.${k} must be a name`;
    return null;
}

/** The card's own fields this check reads, or a reason it is refused. */
function cardProblem(card, label) {
    if (!isObject(card) || !isName(card.id)) return `${label} is not a card`;
    const b = card.boundary;
    if (!isObject(b) || !Object.prototype.hasOwnProperty.call(BOUNDARY_KEYS, b.level)) return `${label}.boundary.level must be person, project or organization`;
    for (const k of Object.keys(b)) if (k !== 'level' && !BOUNDARY_KEYS[b.level].includes(k)) return `${label}.boundary: a ${b.level} card has no ${k}`;
    for (const k of BOUNDARY_KEYS[b.level]) if ((k in b || BOUNDARY_NEEDS[b.level].includes(k)) && !isName(b[k])) return `${label}.boundary.${k} must be a name`;
    if (!isObject(card.consent)) return `${label}.consent is missing`;
    return null;
}

const NO_CONSENT = { reviewed: false, ai_read: false, ai_write: false };

/**
 * Does a revision by AI or a tool give more than the owner gave? Base: the held copy's consent, or nothing for a new
 * card. A tool keeps it exactly; AI leaves the card unreviewed and never allows itself more than the owner did.
 */
function consentChanged(base, next, by) {
    if (by === 'tool') return ['reviewed', 'reviewed_at', 'ai_read', 'ai_write'].some((k) => next[k] !== base[k]);
    return next.reviewed !== false || next.ai_read !== false || (next.ai_write !== false && !(next.ai_write === true && base.ai_write === true));
}

/** Is this work inside the card's limit? */
function inside(boundary, work) {
    if (boundary.level === 'person') return work.for === 'owner';
    if (boundary.level === 'organization') return work.organization === boundary.organization;
    return work.project === boundary.project && (work.organization ?? null) === (boundary.organization ?? null);
}

function read(claims, card, work) {
    const cap = capabilities.check(claims, 'ai.know_card.read');
    if (!cap.allowed) return cap;
    const bad = workProblem(work) || cardProblem(card, 'card');
    if (bad) return deny('know_card.invalid', bad);
    if (!inside(card.boundary, work)) return deny('know_card.outside_boundary', `this work is outside the card's ${card.boundary.level} limit`);
    if (work.by === 'ai' && !(card.consent.reviewed === true && card.consent.ai_read === true)) {
        return deny('know_card.ai_not_allowed', 'AI reads a card only when the owner reviewed it and allowed ai_read');
    }
    return allow();
}

function write(claims, held, incoming, work) {
    const cap = capabilities.check(claims, 'ai.know_card.write');
    if (!cap.allowed) return cap;
    const bad = workProblem(work)
        || (held === null && incoming === null ? 'nothing to write' : null)
        || (held !== null ? cardProblem(held, 'held') : null)
        || (incoming !== null ? cardProblem(incoming, 'incoming') : null);
    if (bad) return deny('know_card.invalid', bad);
    if (work.for !== 'owner') return deny('know_card.not_owner', 'only work for the owner writes a card');
    if (held && incoming && held.id !== incoming.id) return deny('know_card.unrelated', 'held and incoming are different cards');
    for (const [label, card] of [['held', held], ['incoming', incoming]]) {
        if (card && !inside(card.boundary, work)) return deny('know_card.outside_boundary', `this work is outside the ${label} card's ${card.boundary.level} limit`);
    }
    if (!incoming) return work.by === 'person' ? allow() : deny('know_card.ai_not_allowed', 'only the person deletes a card');
    const by = isObject(incoming.provenance) && isObject(incoming.provenance.last_write) ? incoming.provenance.last_write.by : undefined;
    if (by !== work.by) return deny('know_card.writer_mismatch', `the new revision says ${by} wrote it, but ${work.by} is writing`);
    if (work.by === 'ai' && held && held.consent.ai_write !== true) return deny('know_card.ai_not_allowed', 'the owner did not allow AI to write this card');
    if (work.by !== 'person' && consentChanged(held ? held.consent : NO_CONSENT, incoming.consent, work.by)) {
        return deny('know_card.consent_changed', 'only the person reviews a card or changes what AI may do with it');
    }
    return allow();
}

module.exports = { read, write };
