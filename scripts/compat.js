#!/usr/bin/env node
'use strict';
/**
 * Backward-compatibility gate: compares every contract with the same file at the previous release
 * tag (or the ref given as argv[2]) and fails on changes that would break an existing producer or
 * consumer of the same major version:
 *   - a property removed, forbidden (its schema turned to false), or its type changed
 *   - a property newly required
 *   - an enum value removed, or a const changed to another value
 *   - additionalProperties tightened to false
 *   - a catalog entry removed without a deprecation record
 * A breaking change belongs in a new major (<name>.v2.json) with the old file deprecated.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const git = (...a) => { try { return execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const readAt = (ref, rel) => { const s = git('show', `${ref}:${rel}`); return s ? JSON.parse(s) : null; };
const found = [];

/** Appends to problems every change from schema a (the release) to schema b (now) that breaks a producer or consumer. */
function compare(id, a, b, at, problems = found) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return;
    const ta = JSON.stringify(a.type), tb = JSON.stringify(b.type);
    if (a.type !== undefined && ta !== tb) problems.push(`${id} ${at}: type ${ta} -> ${tb}`);
    for (const k of ['enum']) if (Array.isArray(a[k])) for (const v of a[k]) if (!(b[k] || []).includes(v)) problems.push(`${id} ${at}: enum value ${JSON.stringify(v)} removed`);
    // Dropping a const only widens what is accepted; changing it to another value breaks.
    if ('const' in a && 'const' in b && JSON.stringify(a.const) !== JSON.stringify(b.const)) problems.push(`${id} ${at}: const changed`);
    if (a.additionalProperties !== false && b.additionalProperties === false) problems.push(`${id} ${at}: additionalProperties tightened`);
    for (const r of b.required || []) if (!(a.required || []).includes(r)) problems.push(`${id} ${at}: "${r}" newly required`);
    // A property schema may be the boolean false: the property is listed and forbidden, not missing. Test presence,
    // not truthiness. Keeping, allowing or dropping a forbidden one only widens what is accepted; forbidding a
    // property that was allowed breaks a producer that sends it.
    const now = b.properties || {};
    for (const [k, v] of Object.entries(a.properties || {})) {
        if (v === false) continue;
        if (!Object.prototype.hasOwnProperty.call(now, k)) problems.push(`${id} ${at}: property "${k}" removed`);
        else if (now[k] === false) problems.push(`${id} ${at}: property "${k}" now forbidden`);
        else compare(id, v, now[k], `${at}.${k}`, problems);
    }
    if (a.items && b.items) compare(id, a.items, b.items, `${at}[]`, problems);
    (a.oneOf || []).forEach((s, i) => compare(id, s, (b.oneOf || [])[i], `${at}|${i}`, problems));
}

if (require.main !== module) {
    /** The breaking changes from schema a to schema b of contract id, as readable lines (no git, no catalog). */
    module.exports = { breaks: (id, a, b) => { const out = []; compare(id, a, b, '', out); return out; } };
    return;
}

const base = process.argv[2] || git('describe', '--tags', '--abbrev=0', 'HEAD^');
if (!base) { console.log('compat: no previous release tag, nothing to compare'); process.exit(0); }

const oldCat = readAt(base, 'contracts/catalog.json');
const newCat = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8'));
const deprecated = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/deprecations.json'), 'utf8')).deprecations.map(d => d.id));
// A recorded correction (compatibility/corrections.json) is accepted against its one base tag only.
const corrected = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/corrections.json'), 'utf8')).corrections.filter(c => c.base === base).map(c => c.id));
for (const entry of (oldCat ? oldCat.contracts : [])) {
    const now = newCat.contracts.find(c => c.id === entry.id);
    if (!now) { if (!deprecated.has(entry.id)) found.push(`${entry.id}: removed from the catalog without a deprecation`); continue; }
    if (now.schema !== entry.schema) continue;  // new major file; old one must still be listed separately
    if (corrected.has(entry.id)) { console.log(`compat vs ${base}: ${entry.id} is a recorded correction (compatibility/corrections.json)`); continue; }
    compare(entry.id, readAt(base, `contracts/${entry.schema}`), JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts', entry.schema), 'utf8')), '');
}
if (found.length) { console.error(`compat vs ${base}: ${found.length} breaking change(s)\n  ${found.join('\n  ')}`); process.exit(1); }
console.log(`compat vs ${base}: no breaking changes`);
