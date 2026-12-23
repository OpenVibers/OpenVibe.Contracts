'use strict';
/**
 * ai.know-card@1 across copies. One file cannot tell that another copy of the same card exists, so the rule for two
 * copies lives here, once, for every reader:
 *
 *   knowCard.compare(held, incoming)
 *     'newer'     incoming has a higher revision: it may replace the held copy
 *     'same'      same revision and the same content: nothing to do
 *     'older'     incoming has a lower revision: a stale write, never an overwrite
 *     'conflict'  same revision, different content: show both to the owner, never an overwrite. Also a higher
 *                 revision that AI wrote when the held copy does not allow it (consent.ai_write false), or that
 *                 moves the boundary: only the owner lets AI write, and only the owner says how far a card travels
 *     'unrelated' different card ids
 *
 * Both copies must be valid ai.know-card@1 documents; an invalid one throws (code contract.invalid).
 */
const registry = require('./registry');

const ID = 'ai.know-card@1';

/** JSON with object keys sorted, so two copies that differ only in key order compare equal. */
function canonical(value) {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (value && typeof value === 'object') {
        return `{${Object.keys(value).sort().map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
    }
    return JSON.stringify(value);
}

function compare(held, incoming) {
    registry.assertValid(ID, held);
    registry.assertValid(ID, incoming);
    if (held.id !== incoming.id) return 'unrelated';
    if (incoming.revision > held.revision) {
        const ai = incoming.provenance.last_write.by === 'ai';
        if (ai && (!held.consent.ai_write || canonical(incoming.boundary) !== canonical(held.boundary))) return 'conflict';
        return 'newer';
    }
    if (incoming.revision < held.revision) return 'older';
    return canonical(held) === canonical(incoming) ? 'same' : 'conflict';
}

module.exports = { compare };
