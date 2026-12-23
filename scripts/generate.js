#!/usr/bin/env node
'use strict';
/**
 * Regenerates generated/ from contracts/:
 *   generated/json-schema/bundle.json   every schema keyed by contract id (for registries and docs)
 *   generated/typescript/index.d.ts     types for every contract
 *   generated/openapi/<service>.json    OpenAPI 3.1 per service from the capabilities (lib/openapi.js)
 *   generated/openapi/index.json        which services have one, with operation and capability counts
 * `--check` fails if the committed output is stale (used by CI).
 */
const fs = require('fs');
const path = require('path');
const { compile } = require('json-schema-to-typescript');
const { buildOpenApi } = require('../lib/openapi');

const ROOT = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8')).contracts;
const CHECK = process.argv.includes('--check');

// json-schema-to-typescript names a $ref to a $defs entry (Tld, Service...) and, with
// declareExternallyReferenced false, never declares it: inline every $defs ref (local or
// another file's, e.g. product.v1.json#/$defs/tld) before compiling. Cycles stay refs.
function inlineDefs(schema, file, namedRefs) {
    const docs = new Map([[file, schema]]);
    const load = (f) => docs.get(f) || docs.set(f, JSON.parse(fs.readFileSync(f, 'utf8'))).get(f);
    const walk = (node, base, seen) => {
        if (Array.isArray(node)) return node.map(v => walk(v, base, seen));
        if (!node || typeof node !== 'object') return node;
        const { $ref, ...siblings } = node;
        const sharedName = typeof $ref === 'string' && namedRefs.get(path.resolve(path.dirname(base), $ref));
        // Repeated annotated refs make the compiler invent DeskTarget1, DeskTarget2, etc.
        // The target's own catalog entry emits its type. Preserve documentation, and do
        // not replace refs whose siblings constrain the type. Only this TS input changes.
        if (sharedName && Object.keys(siblings).every(k => k === 'description' || k === 'deprecated')) {
            return { ...siblings, tsType: sharedName };
        }
        const m = typeof $ref === 'string' && $ref.match(/^([^#]*)#\/\$defs\/([^/]+)$/);
        if (m && !/^[a-z]+:/.test(m[1])) {
            const target = m[1] ? path.resolve(path.dirname(base), m[1]) : base;
            const key = `${target}#${m[2]}`;
            const def = load(target).$defs?.[m[2]];
            if (def !== undefined && !seen.has(key)) {
                return walk({ ...def, ...siblings }, target, new Set([...seen, key]));
            }
        }
        const out = {};
        for (const [k, v] of Object.entries(node)) if (k !== '$defs') out[k] = walk(v, base, seen);
        return out;
    };
    return walk(schema, file, new Set());
}

// json-schema-to-typescript declares every schema it resolves, including one another catalog entry
// $refs; that entry then emits the same alias again. Keep each top-level declaration once: drop a
// referenced declaration whose name another entry owns (that entry declares it), and any name a
// previous compile block already emitted. A compile block is a run of top-level declarations, each
// introduced by its JSDoc comment.
function onlyOnce(ts, title, owned, emitted) {
    const kept = [];
    let declaration = null;
    let pending = [];
    const flush = () => {
        if (!declaration) return;
        const drop = (declaration.name !== title && owned.has(declaration.name)) || emitted.has(declaration.name);
        if (!drop) { kept.push(...declaration.lines); emitted.add(declaration.name); }
        declaration = null;
    };
    for (const line of ts.split('\n')) {
        const head = line.match(/^export (?:interface|type|enum|const|declare) (\w+)/);
        if (head) { flush(); declaration = { name: head[1], lines: [...pending, line] }; pending = []; }
        else if (declaration && /^\/\*\*/.test(line)) { flush(); pending = [line]; }
        else if (declaration) declaration.lines.push(line);
        else pending.push(line);
    }
    flush();
    return [...kept, ...pending].join('\n');
}

// The generator does not understand JSON Schema conditionals: nested allOf/if/then can
// erase item properties and emit arrays of unknown records. Keep the wire field types,
// leaving conditional pairings and bounds to the unchanged schema bundle and validate().
function conditionalTypeShape(node) {
    if (Array.isArray(node)) return node.map(conditionalTypeShape);
    if (!node || typeof node !== 'object') return node;
    const out = {};
    for (const [key, value] of Object.entries(node)) {
        if (key === 'allOf') {
            const staticRules = value.filter(rule => !Object.hasOwn(rule, 'if'));
            if (staticRules.length) out[key] = conditionalTypeShape(staticRules);
        } else out[key] = conditionalTypeShape(value);
    }
    return out;
}

// agents.step@1 pairs a child's status with its fields through if/then (1.4.0): its type keeps the wire fields
// and validate() keeps the pairing. agents.step.appended is that step whole (a bare $ref), so it follows it.
const WIRE_TYPES = new Set(['agents.step', 'agents.step.appended']);
function wholeRef(shape, file) {
    if (typeof shape.$ref !== 'string' || shape.$ref.includes('#')) return shape;
    const { $ref, ...own } = shape;
    const { $id, $schema, title, description, ...target } = JSON.parse(fs.readFileSync(path.resolve(path.dirname(file), $ref), 'utf8'));
    return { ...target, ...own };
}

(async () => {
    const stale = [];
    const bundle = { _about: 'Generated by scripts/generate.js. Do not edit.', contracts: {} };
    let dts = '/* Generated by scripts/generate.js from contracts/. Do not edit. */\n/* eslint-disable */\n';
    const schemas = new Map(catalog.map((entry) => [entry.schema, JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts', entry.schema), 'utf8'))]));
    // An id with more than one major in the catalog is keyed `id@N` in the bundle, so neither version
    // overwrites the other; every other id keeps its bare key.
    const majors = new Map();
    for (const e of catalog) majors.set(e.id, (majors.get(e.id) || 0) + 1);
    const namedRefs = new Map(['link/desk-target.v1.json'].filter(rel => schemas.has(rel))
        .map(rel => [path.join(ROOT, 'contracts', rel), schemas.get(rel).title]));
    const owned = new Set([...schemas.values()].map((s) => s.title));
    const emitted = new Set();
    for (const entry of catalog) {
        const file = path.join(ROOT, 'contracts', entry.schema);
        const schema = schemas.get(entry.schema);
        const bundleKey = majors.get(entry.id) > 1 ? `${entry.id}@${entry.version.split('.')[0]}` : entry.id;
        bundle.contracts[bundleKey] = { version: entry.version, owner: entry.owner, status: entry.status, schema };
        // AG-UI's event union references its local protocol definitions from its public types.
        const streaming = entry.id.startsWith('streaming.');
        const reportUsage = entry.id === 'report.ai-usage-result' || entry.id === 'report.ai-usage-me-result';
        const shape = inlineDefs(schema, file, namedRefs);
        const typeShape = WIRE_TYPES.has(entry.id) ? conditionalTypeShape(wholeRef(shape, file))
            : streaming || reportUsage ? conditionalTypeShape(shape) : shape;
        const ts = await compile(typeShape, schema.title, {
            ignoreMinAndMaxItems: streaming,  // a bounded track/range list is still an array for callers
            bannerComment: '', cwd: path.dirname(file), declareExternallyReferenced: schema.title === 'AgentUiEvent',
            additionalProperties: false, strictIndexSignatures: true, format: true,
            $refOptions: { resolve: { http: false } },
        });
        dts += `\n/** ${entry.id}@${entry.version} (owner: ${entry.owner}) */\n${onlyOnce(ts, schema.title, owned, emitted)}`;
    }
    const out = {
        'generated/json-schema/bundle.json': JSON.stringify(bundle, null, 2) + '\n',
        'generated/typescript/index.d.ts': dts,
    };
    const api = buildOpenApi();
    for (const [svc, doc] of Object.entries(api.docs)) out[`generated/openapi/${svc}.json`] = JSON.stringify(doc, null, 1) + '\n';
    out['generated/openapi/index.json'] = JSON.stringify({ _about: 'Generated by scripts/generate.js (lib/openapi.js). Do not edit.', services: api.index }, null, 2) + '\n';
    // A service that no longer owns an active capability loses its document.
    const apiDir = path.join(ROOT, 'generated/openapi');
    for (const f of fs.existsSync(apiDir) ? fs.readdirSync(apiDir) : []) {
        if (!out[`generated/openapi/${f}`]) { if (CHECK) stale.push(`generated/openapi/${f}`); else fs.unlinkSync(path.join(apiDir, f)); }
    }
    for (const [rel, body] of Object.entries(out)) {
        const p = path.join(ROOT, rel);
        const prev = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null;
        if (prev !== body) {
            if (CHECK) stale.push(rel); else { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); }
        }
    }
    if (stale.length) { console.error(`stale generated files (run npm run generate): ${stale.join(', ')}`); process.exit(1); }
    console.log(CHECK ? 'generated/: up to date' : 'generated/: written');
})().catch(e => { console.error(e); process.exit(1); });
