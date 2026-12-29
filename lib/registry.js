'use strict';
/** Loads the catalog and compiles every schema once (Ajv, JSON Schema 2020-12). */
const fs = require('fs');
const { checkFields } = require('./usernames');
const { checkStreaming } = require('./streaming');
const { checkRemoval } = require('./archive-removal');
const { checkSound } = require('./sounds');
const path = require('path');
const Ajv2020 = require('ajv/dist/2020');
const addFormats = require('ajv-formats');

const ROOT = path.join(__dirname, '..');
const CONTRACTS = path.join(ROOT, 'contracts');
const catalog = JSON.parse(fs.readFileSync(path.join(CONTRACTS, 'catalog.json'), 'utf8')).contracts;
const aliases = JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/aliases.json'), 'utf8')).aliases;
const deprecations = JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/deprecations.json'), 'utf8')).deprecations;

const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false, allowUnionTypes: true });
addFormats(ajv);
// One contract id may hold more than one major (a v2 file, a catalog entry each). The bare id always
// resolves to the newest major listed, and `id@N` to that major, so a v1 caller keeps resolving while
// a v2 caller names it exactly. The catalog lists versions in ascending order.
const byRef = new Map();
for (const entry of catalog) {
    const schema = JSON.parse(fs.readFileSync(path.join(CONTRACTS, entry.schema), 'utf8'));
    ajv.addSchema(schema);
    const record = { ...entry, $id: schema.$id, schemaObject: schema };
    byRef.set(`${entry.id}@${entry.version.split('.')[0]}`, record);
    byRef.set(entry.id, record);
}

/** 'identity.subject-ref' | 'identity.subject-ref@1' | an alias -> catalog entry (the newest major, or the named one). */
function resolve(ref) {
    const [raw, major] = String(ref).split('@');
    const id = aliases[raw] || raw;
    const entry = major ? byRef.get(`${id}@${major}`) : byRef.get(id);
    if (!entry) {
        const known = byRef.get(id);
        if (major && known) throw new Error(`contract "${id}" is v${known.version}, not @${major}`);
        throw new Error(`unknown contract "${ref}"`);
    }
    return entry;
}

/**
 * Orders two RFC 3339 date-times to their last fraction digit: -1, 0, 1, or NaN when either cannot be read. Date.parse
 * alone keeps milliseconds only, so a review at .0001 would cover a write at .0009 (Python writes microseconds).
 */
function compareInstants(a, b) {
    const parse = (s) => {
        const m = /^(\d{4}-\d\d-\d\d[Tt ]\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$/.exec(String(s));
        return m ? { ms: Date.parse(m[1] + m[3]), frac: m[2] || '' } : { ms: NaN, frac: '' };
    };
    const x = parse(a);
    const y = parse(b);
    if (Number.isNaN(x.ms) || Number.isNaN(y.ms)) return NaN;
    if (x.ms !== y.ms) return x.ms < y.ms ? -1 : 1;
    const n = Math.max(x.frac.length, y.frac.length);
    const fx = x.frac.padEnd(n, '0');
    const fy = y.frac.padEnd(n, '0');
    return fx === fy ? 0 : (fx < fy ? -1 : 1);
}

function validate(ref, value) {
    const entry = resolve(ref);
    const fn = ajv.getSchema(entry.$id);
    const valid = fn(value);
    if (valid && entry.id.startsWith('network.username') && entry.version.startsWith('1.')) {
        const error = checkFields(entry.id, value);
        if (error) return { valid: false, errors: [error] };
    }
    if (valid && entry.id.startsWith('streaming.') && entry.version.startsWith('1.')) {
        const error = checkStreaming(entry.id, value);
        if (error) return { valid: false, errors: [error] };
    }
    if (valid && /^media\.sound(-recipe|-peaks|-quote-result|-create-request|-live-result)?$/.test(entry.id) && entry.version.startsWith('1.')) {
        const error = checkSound(entry.id, value);
        if (error) return { valid: false, errors: [error] };
    }
    if (valid && entry.id === 'media.moment.created' && entry.version.startsWith('1.')) {
        // JSON Schema cannot order two fields: a moment is a non-empty elapsed window.
        if (!(value.from_ms < value.to_ms)) return { valid: false, errors: [{ path: '/to_ms', message: 'must be greater than from_ms' }] };
    }
    if (valid && entry.id === 'chat.archive-removal-request' && entry.version.startsWith('1.')) {
        const error = checkRemoval(entry.id, value);
        if (error) return { valid: false, errors: [error] };
    }
    if (valid && entry.id === 'ai.know-card' && entry.version.startsWith('1.') && value.consent.reviewed) {
        // JSON Schema cannot order two times: a review covers only what was written before it, so a write after the
        // review leaves the card unreviewed and AI may not read it.
        if (!(compareInstants(value.consent.reviewed_at, value.provenance.last_write.at) >= 0)) {
            return { valid: false, errors: [{ path: '/consent/reviewed_at', message: 'must not be earlier than provenance.last_write.at' }] };
        }
    }
    if (valid && entry.id === 'ai.memory-export' && entry.version.startsWith('1.') && value.scope !== undefined) {
        // JSON Schema cannot compare two fields: a file limited to one scope (1.1.0) holds only that scope's items, so a
        // file labelled `org:acme` can never carry a personal (`user`) note or another organization's note.
        const at = value.items.findIndex(i => i.scope !== value.scope);
        if (at >= 0) return { valid: false, errors: [{ path: `/items/${at}/scope`, message: 'must equal the file scope' }] };
    }
    return { valid, errors: valid ? [] : fn.errors.map(e => ({ path: e.instancePath || '/', message: e.message })) };
}

function assertValid(ref, value) {
    const r = validate(ref, value);
    if (!r.valid) {
        const err = new Error(`${ref}: ${r.errors.map(e => `${e.path} ${e.message}`).join('; ')}`);
        err.code = 'contract.invalid';
        err.errors = r.errors;
        throw err;
    }
    return value;
}

function schema(ref) { return resolve(ref).schemaObject; }

module.exports = { catalog, aliases, deprecations, resolve, validate, assertValid, schema, ajv, ROOT };
