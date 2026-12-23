#!/usr/bin/env node
'use strict';
/**
 * Backward-compatibility gate: compares every contract with the same file at the previous release
 * tag (or the ref given as argv[2]) and fails on changes that would break an existing producer or
 * consumer of the same major version:
 *   - a property removed, or its type changed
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

/**
 * Appends to `problems` every change from schema `a` (the release) to `b` (now) that breaks a producer or consumer.
 * A property schema may be the boolean `false` ("this property must not be sent", as ai.creation@1's evidence
 * states use): it is a listed property, not a missing one. Removing a `false` property only widens what is
 * accepted; turning a property that was allowed into `false` breaks whoever sends it.
 */
function compare(problems, id, a, b, at) {
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return;
    const ta = JSON.stringify(a.type), tb = JSON.stringify(b.type);
    if (a.type !== undefined && ta !== tb) problems.push(`${id} ${at}: type ${ta} -> ${tb}`);
    for (const k of ['enum']) if (Array.isArray(a[k])) for (const v of a[k]) if (!(b[k] || []).includes(v)) problems.push(`${id} ${at}: enum value ${JSON.stringify(v)} removed`);
    // Dropping a const only widens what is accepted; changing it to another value breaks.
    if ('const' in a && 'const' in b && JSON.stringify(a.const) !== JSON.stringify(b.const)) problems.push(`${id} ${at}: const changed`);
    if (a.additionalProperties !== false && b.additionalProperties === false) problems.push(`${id} ${at}: additionalProperties tightened`);
    for (const r of b.required || []) if (!(a.required || []).includes(r)) problems.push(`${id} ${at}: "${r}" newly required`);
    const now = b.properties || {};
    for (const [k, v] of Object.entries(a.properties || {})) {
        const listed = Object.prototype.hasOwnProperty.call(now, k);
        if (v === false) continue;  // forbidden before: dropping or allowing it only widens
        if (!listed) problems.push(`${id} ${at}: property "${k}" removed`);
        else if (now[k] === false) problems.push(`${id} ${at}: property "${k}" now forbidden`);
        else compare(problems, id, v, now[k], `${at}.${k}`);
    }
    if (a.items && b.items) compare(problems, id, a.items, b.items, `${at}[]`);
    (a.oneOf || []).forEach((s, i) => compare(problems, id, s, (b.oneOf || [])[i], `${at}|${i}`));
}

if (require.main !== module) { module.exports = { compare }; return; }

const git = (...a) => { try { return execFileSync('git', ['-C', ROOT, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; } };
const base = process.argv[2] || git('describe', '--tags', '--abbrev=0', 'HEAD^');
if (!base) { console.log('compat: no previous release tag, nothing to compare'); process.exit(0); }

const readAt = (ref, rel) => { const s = git('show', `${ref}:${rel}`); return s ? JSON.parse(s) : null; };
const problems = [];

const oldCat = readAt(base, 'contracts/catalog.json');
const newCat = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8'));
const deprecated = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/deprecations.json'), 'utf8')).deprecations.map(d => d.id));
// A recorded correction (compatibility/corrections.json) is accepted against its one base tag only.
const corrected = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/corrections.json'), 'utf8')).corrections.filter(c => c.base === base).map(c => c.id));
for (const entry of (oldCat ? oldCat.contracts : [])) {
    const now = newCat.contracts.find(c => c.id === entry.id);
    if (!now) { if (!deprecated.has(entry.id)) problems.push(`${entry.id}: removed from the catalog without a deprecation`); continue; }
    if (now.schema !== entry.schema) continue;  // new major file; old one must still be listed separately
    if (corrected.has(entry.id)) { console.log(`compat vs ${base}: ${entry.id} is a recorded correction (compatibility/corrections.json)`); continue; }
    compare(problems, entry.id, readAt(base, `contracts/${entry.schema}`), JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts', entry.schema), 'utf8')), '');
}
if (problems.length) { console.error(`compat vs ${base}: ${problems.length} breaking change(s)\n  ${problems.join('\n  ')}`); process.exit(1); }
console.log(`compat vs ${base}: no breaking changes`);
