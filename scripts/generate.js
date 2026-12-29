#!/usr/bin/env node
'use strict';
/**
 * Regenerates generated/ from contracts/:
 *   generated/json-schema/bundle.json   every schema keyed by contract id (for registries and docs)
 *   generated/typescript/index.d.ts     types for every contract
 *   generated/openapi/<service>.json    OpenAPI 3.1 per service from the capabilities (lib/openapi.js)
 *   generated/openapi/index.json        which services have one, with operation and capability counts
 *   generated/python/openvibe_contracts the Python clients of the supported journeys (lib/python.js)
 * `--check` fails if the committed output is stale (used by CI).
 */
const fs = require('fs');
const path = require('path');
const { compile } = require('json-schema-to-typescript');
const { buildOpenApi } = require('../lib/openapi');
const { buildPython } = require('../lib/python');

const ROOT = path.join(__dirname, '..');
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8')).contracts;
const CHECK = process.argv.includes('--check');

// json-schema-to-typescript names a $ref to a $defs entry (Tld, Service...) and, with
// declareExternallyReferenced false, never declares it: inline every $defs ref (local or
// another file's, e.g. product.v1.json#/$defs/tld) before compiling. Cycles stay refs.
function inlineDefs(schema, file, namedRefs) {
    const docs = new Map([[file, schema]]);
    const load = (f) => docs.get(f) || docs.set(f, JSON.parse(fs.readFileSync(f, 'utf8'))).get(f);
    const walk = (node, base, seen, required = false) => {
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
            // A contains/maxContains rule (one track per kind) is a count, not a shape: leave it to validate().
            const staticRules = value.filter(rule => !Object.hasOwn(rule, 'if') && !Object.hasOwn(rule, 'contains'));
            if (staticRules.length) out[key] = conditionalTypeShape(staticRules);
        } else out[key] = conditionalTypeShape(value);
    }
    return out;
}

// agents.step@1 pairs a child's status with its fields through if/then (1.4.0): its type keeps the wire fields
// and validate() keeps the pairing. agents.step.appended is that step whole (a bare $ref), so it follows it.
const WIRE_TYPES = new Set(['agents.step', 'agents.step.appended']);
function wholeRef(shape, file) {
    // A file ref (agents.step.appended is agents.step; agents.step's CHILD.AGENT is agents.run@1's AGENT) becomes the
    // schema it points at, read relative to the file that holds it, so the type has the fields and no dangling name.
    const walk = (node, base, seen, required = false) => {
        if (Array.isArray(node)) return node.map(v => walk(v, base, seen));
        if (!node || typeof node !== 'object') return node;
        const { $ref, ...own } = node;
        if (typeof $ref === 'string' && !$ref.startsWith('#') && !/^[a-z]+:/i.test($ref)) {
            const [ref, pointer = ''] = $ref.split('#');
            const target = path.resolve(path.dirname(base), ref);
            const key = `${target}#${pointer}`;
            if (seen.has(key)) throw new Error(`${file}: circular $ref ${$ref}`);
            const whole = JSON.parse(fs.readFileSync(target, 'utf8'));
            let doc = whole;
            for (const part of pointer.split('/').slice(1)) doc = doc?.[part.replace(/~1/g, '/').replace(/~0/g, '~')];
            if (doc === undefined) throw new Error(`${file}: $ref ${$ref} points at nothing`);
            // A field of another catalog type is that type's field, by name: AgentsRun["agent"], declared once. An
            // optional field's indexed type admits undefined, which is right only where the field is optional here too;
            // a required one would need a lib helper (Exclude) the generated types never name, so it stops the build.
            const field = pointer.match(/^\/properties\/([^/]+)$/);
            if (field && whole.title && !Object.keys(own).some(k => k !== 'description')) {
                if (required && !(whole.required || []).includes(field[1])) throw new Error(`${file}: $ref ${$ref} is required here but optional in ${whole.title}`);
                return { ...own, tsType: `${whole.title}[${JSON.stringify(field[1])}]` };
            }
            const { $id, $schema, title, ...rest } = doc;
            if (!pointer) delete rest.description;
            return walk({ ...rest, ...own }, target, new Set([...seen, key]));
        }
        const out = {};
        for (const [k, v] of Object.entries(node)) {
            out[k] = k === 'properties' && v && typeof v === 'object' && !Array.isArray(v)
                ? Object.fromEntries(Object.entries(v).map(([name, prop]) => [name, walk(prop, base, seen, (node.required || []).includes(name))]))
                : walk(v, base, seen);
        }
        return out;
    };
    return walk(shape, file, new Set());
}

// A schema that is one catalog type plus fields it makes required (network.route-location-record@1: a location
// with its revision always present) compiles to a bare alias of that type, dropping the required fields. Publish
// it as the type with those fields required, so a handler cannot return what validate() refuses.
function requiredRefTypeShape(schema, file, owners, schemas) {
    const keys = Object.keys(schema).filter(k => !['$schema', '$id', 'title', 'description', 'type'].includes(k));
    const ref = schema.allOf?.length === 1 && Object.keys(schema.allOf[0]).length === 1 && schema.allOf[0].$ref;
    const target = typeof ref === 'string' && !ref.includes('#') && path.resolve(path.dirname(file), ref);
    const base = target && owners.get(target);
    if (!base || keys.length !== 2 || !keys.includes('allOf') || !keys.includes('required')) return schema;
    const scalar = { integer: 'number', number: 'number', string: 'string', boolean: 'boolean' };
    const fields = schema.required.map(f => [f, scalar[schemas.get(target).properties?.[f]?.type]]);
    if (fields.some(([, t]) => !t)) return schema;
    const extra = fields.map(([f, t]) => `${JSON.stringify(f)}: ${t};`).join(' ');
    return { title: schema.title, description: schema.description, tsType: `${base} & { ${extra} }` };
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
    const routeFiles = catalog.filter(e => e.id.startsWith('network.route')).map(e => [path.join(ROOT, 'contracts', e.schema), schemas.get(e.schema)]);
    const routeOwners = new Map(routeFiles.map(([f, s]) => [f, s.title]));
    const routeSchemas = new Map(routeFiles);
    const emitted = new Set();
    for (const entry of catalog) {
        const file = path.join(ROOT, 'contracts', entry.schema);
        const schema = schemas.get(entry.schema);
        const bundleKey = majors.get(entry.id) > 1 ? `${entry.id}@${entry.version.split('.')[0]}` : entry.id;
        bundle.contracts[bundleKey] = { version: entry.version, owner: entry.owner, status: entry.status, schema };
        // AG-UI's event union references its local protocol definitions from its public types.
        const streaming = entry.id.startsWith('streaming.');
        const reportUsage = entry.id === 'report.ai-usage-result' || entry.id === 'report.ai-usage-me-result';
        // The analytics answer's one-granularity rule (day rows, hour rows, never both) is a root if/then pair.
        const analyticsAnswer = entry.id === 'network.analytics-query-result';
        // A basic video analysis reads no picture: root if/then rules over its depth and scope (the report and its event).
        const videoAnalysis = entry.id === 'ai.video-analysis' || entry.id === 'ai.video_analysis.updated';
        // The timeline signals answer holds one track per kind with array-level contains rules.
        const timelineSignals = entry.id === 'media.timeline-signals';
        // A route schema's root rules are all if/then pairs (a 401, 403 or 429 is refused; mode location carries
        // a credential): compiled, they open the type to any key, so a mistyped field (stats for status) would
        // compile. Keep the closed object type; the pairings stay in the bundle and validate().
        const route = entry.id.startsWith('network.route');
        const shape = inlineDefs(route ? requiredRefTypeShape(schema, file, routeOwners, routeSchemas) : schema, file, namedRefs);
        const typeShape = WIRE_TYPES.has(entry.id) ? conditionalTypeShape(wholeRef(shape, file))
            : streaming || reportUsage || analyticsAnswer || videoAnalysis || route || timelineSignals ? conditionalTypeShape(shape) : shape;
        const ts = await compile(typeShape, schema.title, {
            ignoreMinAndMaxItems: streaming || timelineSignals,  // a bounded track/range list is still an array for callers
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
    Object.assign(out, buildPython(api.docs, JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version));
    // A service that no longer owns an active capability loses its document, and a journey dropped loses its client.
    for (const dir of ['generated/openapi', 'generated/python/openvibe_contracts']) {
        const abs = path.join(ROOT, dir);
        for (const f of fs.existsSync(abs) ? fs.readdirSync(abs) : []) {
            if (f === '__pycache__' || out[`${dir}/${f}`]) continue;
            if (CHECK) stale.push(`${dir}/${f}`); else fs.unlinkSync(path.join(abs, f));
        }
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
