require('./search-attempts.test');
require('./levels.test');
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const contracts = require('..');
const { ids, http, capabilities, services } = contracts;

const ROOT = path.join(__dirname, '..');
const BASE = 'https://openvibe.network/contracts/';
let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n++; };

// Skips: a sub-script below that cannot run something prints `<label>: skipped (<why>)`, and then the
// last line says `N checks passed, K skipped (…)`, never the plain `N checks passed`; --strict (or
// OV_TEST_STRICT=1) makes a skip fail the run. SKIP_RE and skipsIn are openvibe-shared/test-runner's,
// copied because this package does not depend on openvibe-shared.
const SKIP_RE = /^[ \t]*[\w .,'()/+#-]{1,120}: skipped \((.+)\)[ \t]*$/gm;
function skipsIn(output) {
    const out = [];
    for (const m of String(output || '').matchAll(SKIP_RE)) {
        const line = m[0].trim();
        if (!out.includes(line)) out.push(line);
    }
    return out;
}
const strict = process.argv.includes('--strict') || process.env.OV_TEST_STRICT === '1';
// A named file runs alone: node test/run.js chat-archive-contracts runs that file and the checks around it,
// not the whole estate (the reviewer's run of one file waited for the files before it). Only the words the user
// typed are selectors - the node binary and this script's own path are not - because a selector set that is never
// empty by accident skips nearly every sub-test and still says "checks passed".
const { selectorsFrom, unmatched } = require('./selection');
const only = selectorsFrom(process.argv);
const skips = [];
const ran = [];
let listed = 0;
/** Runs a script with its output shown, as the inherited-stdio calls did (a failure throws), and reads its skip lines. */
function sub(file, ...args) {
    const name = path.basename(file);
    listed++;
    if (only.length && !only.some((w) => name.includes(w))) return;   // a named file runs alone
    const r = spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    process.stdout.write(r.stdout || '');
    process.stderr.write(r.stderr || '');
    if (r.error) throw r.error;
    if (r.status !== 0) throw new Error(`${path.relative(ROOT, file)} exited ${r.status ?? r.signal}`);
    for (const line of skipsIn(`${r.stdout}${r.stderr}`)) if (!skips.includes(line)) skips.push(line);
    ran.push(name);
}

sub(path.join(ROOT, 'test/compare-comparison.test.js'));
sub(path.join(ROOT, 'test/ai-creation-catalogue.test.js'));
sub(path.join(ROOT, 'test/ai-video-analysis-basic.test.js'));
sub(path.join(ROOT, 'test/ai-know-card.test.js'));
sub(path.join(ROOT, 'test/feed-group-item-text.test.js'));
sub(path.join(ROOT, 'test/achievement-cards-contract.test.js'));
sub(path.join(ROOT, 'test/profile-picture-public-contracts.test.js'));
sub(path.join(ROOT, 'test/trade-public-reads.test.js'));
sub(path.join(ROOT, 'test/sources-watchlist-write.test.js'));
sub(path.join(ROOT, 'test/notification-upsert-revision.test.js'));
sub(path.join(ROOT, 'test/ai-memory-org-scope.test.js'));
sub(path.join(ROOT, 'test/inventory-free-items.test.js'));
sub(path.join(ROOT, 'test/codes-hosted-worker.test.js'));
sub(path.join(ROOT, 'test/agents-step-child.test.js'));
sub(path.join(ROOT, 'test/action-failures-have-words-and-counts.test.js'));
sub(path.join(ROOT, 'test/account-export-truncated.test.js'));
sub(path.join(ROOT, 'test/actor-assignment-grant.test.js'));
sub(path.join(ROOT, 'test/link-brand.test.js'));
sub(path.join(ROOT, 'test/usernames.test.js'));
sub(path.join(ROOT, 'test/link-compute.test.js'));
sub(path.join(ROOT, 'test/money-reasons.test.js'));
sub(path.join(ROOT, 'test/elements.test.js'));
sub(path.join(ROOT, 'test/system-map.test.js'));
sub(path.join(ROOT, 'test/streaming-contracts.test.js'));
sub(path.join(ROOT, 'test/desk-target-types.test.js'));
sub(path.join(ROOT, 'test/desk-receipt-honesty.test.js'));
sub(path.join(ROOT, 'test/thread-reference.test.js'));
sub(path.join(ROOT, 'test/ai-credential-limit-near.test.js'));
sub(path.join(ROOT, 'test/openre-outside-platforms.test.js'));
sub(path.join(ROOT, 'test/openre-session-captions.test.js'));
sub(path.join(ROOT, 'test/openre-paid-lines.test.js'));
sub(path.join(ROOT, 'test/browser-routine.test.js'));
sub(path.join(ROOT, 'test/agent-stream-state-v3.test.js'));
sub(path.join(ROOT, 'test/chat-event-retired-frames.test.js'));
sub(path.join(ROOT, 'test/routes.test.js'));
sub(path.join(ROOT, 'test/run-workspace-capabilities.test.js'));
sub(path.join(ROOT, 'test/codes-task-keep.test.js'));

// ── Catalog integrity ────────────────────────────────────────────────────
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.v\d+\.json$/.test(e.name)) files.push(path.relative(path.join(ROOT, 'contracts'), p)); } })(path.join(ROOT, 'contracts'));
for (const f of files) ok(contracts.catalog.some(c => c.schema === f), `${f} is in catalog.json`);
for (const c of contracts.catalog) {
    for (const k of ['id', 'version', 'owner', 'schema', 'visibility', 'compatibility', 'status']) ok(c[k], `${c.id} has ${k}`);
    const ref = `${c.id}@${c.version.split('.')[0]}`;
    const s = contracts.schema(ref);
    ok(s.$id === BASE + c.schema, `${ref} $id matches its path`);
    ok(c.schema.endsWith(`.v${c.version.split('.')[0]}.json`), `${ref} file major matches version ${c.version}`);
    ok(s.title && s.description, `${ref} has title and description`);
    ok(/^\d+\.\d+\.\d+$/.test(c.version), `${c.id} semver`);
}
for (const d of contracts.catalog.length ? JSON.parse(fs.readFileSync(path.join(ROOT, 'compatibility/deprecations.json'), 'utf8')).deprecations : []) {
    ok(d.replacement && contracts.resolve(d.replacement), `deprecation ${d.id} names an existing replacement`);
    ok(d.removeAfter, `deprecation ${d.id} has a window`);
}
// ── The sources categories: one list, three contracts ──
// sources.source@1 and sources.item@1 carry a category, and sources.category@1 names the same
// categories with the window each one keeps. Three copies of the list is a drift risk, so the
// lists are compared here: a category added to one of them without the others fails the run.
const sourceCategories = contracts.schema('sources.source@1').properties.category.enum;
const itemCategories = contracts.schema('sources.item@1').properties.category.enum;
const categoryKeys = contracts.schema('sources.category@1').properties.key.enum;
ok(JSON.stringify(sourceCategories) === JSON.stringify(itemCategories), 'sources.source@1 and sources.item@1 name the same categories');
ok(JSON.stringify(sourceCategories) === JSON.stringify(categoryKeys), 'sources.category@1 names the same categories');
ok(new Set(sourceCategories).size === sourceCategories.length, 'the categories are distinct');

// ── Fixtures: every contract has examples that pass and counter-examples that fail ──
// A contract with a helper that holds it to more than its schema is checked with that helper, so
// its invalid fixtures can break those rules too (a tool example whose input its own schema refuses).
const FULL_CHECK = {
    'tools.tool': (v) => contracts.tools.checkDescriptor(v), 'tools.tool-list': (v) => contracts.tools.checkList(v),
    'zone.object-zone': (v) => contracts.zones.checkObjectZone(v), 'zone.object-zone-list': (v) => contracts.zones.checkObjectZoneList(v),
    'zone.object-zone-usage': (v) => contracts.zones.checkObjectZoneUsage(v), 'common.usage-recorded': (v) => contracts.usage.checkUsageRecorded(v),
    'common.resource-name': (v) => contracts.resources.checkName(v), 'common.resource-control-request': (v) => contracts.resources.checkControlRequest(v),
    'common.resource-control-result': (v) => contracts.resources.checkControlResult(v),
    // A tool's entry has to name one of the document's own code resources, a cross-field rule JSON
    // Schema cannot state (the registry checks it too, before it stores anything).
    'actor.skill': (v, ref) => {
        const r = contracts.validate(ref, v);
        if (!r.valid) return r;
        const paths = new Set((v.resources || []).map((x) => x.path));
        const missing = (v.tools || []).filter((t) => !paths.has(t.entry));
        return missing.length
            ? { valid: false, errors: missing.map((t) => ({ path: '/tools', message: `entry ${t.entry} names no resource` })) }
            : r;
    },
    // A coarse device answer carries at most two decimals of lat and lng (HO12). JSON Schema cannot count
    // decimal places, so the description says it, Actor rounds the share and this suite holds the fixtures to it.
    'actor.approval-answer': (v, ref) => {
        const r = contracts.validate(ref, v);
        if (!r.valid || !v.location || v.location.precise !== false) return r;
        const places = (x) => {
            const s = String(x);
            return /[eE]/.test(s) ? 99 : (s.split('.')[1] || '').length;
        };
        const coarse = ['lat', 'lng'].filter((k) => places(v.location[k]) > 2);
        return coarse.length
            ? { valid: false, errors: coarse.map((k) => ({ path: `/location/${k}`, message: 'a coarse location carries at most two decimals' })) }
            : r;
    },
};
/** The ref a fixture names itself (`skill: actor.skill@2`) or the bare id (newest major) when it names none. */
const majorRef = (id, value) => {
    if (!value || typeof value !== 'object') return id;
    for (const v of Object.values(value)) {
        if (typeof v !== 'string' || !v.startsWith(`${id}@`)) continue;
        const major = v.slice(id.length + 1);
        if (/^\d+$/.test(major) && contracts.catalog.some((e) => e.id === id && e.version.split('.')[0] === major)) return `${id}@${major}`;
    }
    return id;
};
// `fixtures/<id>/` is one set per contract id, checked against the major the document names, or its
// newest major when it names none (a v1 file's fixtures stay valid under an additive v2, and a v2-only
// example belongs there too).
for (const c of [...new Map(contracts.catalog.map((e) => [e.id, e])).values()]) {
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(ROOT, 'fixtures', c.id, kind);
        const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')) : [];
        ok(list.length > 0, `${c.id} has ${kind} fixtures`);
        for (const f of list) {
            const value = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            const ref = c.id === 'network.menu-feeds' ? 'network.menu-feeds@1' : majorRef(c.id, value);
            const r = FULL_CHECK[c.id] ? FULL_CHECK[c.id](value, ref) : contracts.validate(ref, value);
            ok(r.valid === (kind === 'valid'), `${c.id} ${kind}/${f}: ${r.valid ? 'passed' : JSON.stringify(r.errors)}`);
        }
    }
}
ok(contracts.validate('network.menu-feeds@2', { order: ['today:today'], off: [], updated_at: null }).valid,
    'menu-feeds v2 keeps an ordered default-on choice');
ok(!contracts.validate('network.menu-feeds@2', { order: ['today:today', 'today:today'], off: [], updated_at: null }).valid,
    'menu-feeds v2 refuses duplicate order ids');
assert.throws(() => contracts.resolve('identity.subject-ref@2'), /not @2/);
ok(contracts.resolve('ai.credential-put@1').schema === 'ai/credential-put.v1.json' && contracts.resolve('ai.credential-put@2').schema === 'ai/credential-put.v2.json'
    && contracts.resolve('ai.credential-put').version === '2.0.0', 'a contract with two majors resolves by id (newest) or by major');
assert.throws(() => contracts.assertValid('identity.subject-ref', { type: 'user', id: '1' }), e => e.code === 'contract.invalid');

// ── UI surfaces and layouts (make your own controls, 2026-11-11) ─────────
// ui.surface@1 is the catalog a product publishes; ui.layout@1 arranges only what it has. The
// catalog's own consistency is not something JSON Schema can state: a part's tint has to be one of
// the surface's theme tokens, part ids are unique, and a never_covers target is a real part.
{
    const surface = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/ui.surface/valid/bot-controls.json'), 'utf8'));
    const partIds = new Set(surface.parts.map((p) => p.id));
    ok(partIds.size === surface.parts.length, 'ui.surface part ids are unique');
    for (const p of surface.parts) {
        for (const tint of p.styles.tints) ok(surface.theme_tokens.includes(tint), `${surface.id}/${p.id} tint ${tint} is a theme token`);
        for (const target of p.never_covers || []) ok(partIds.has(target), `${surface.id}/${p.id} never_covers names ${target}`);
        const cols = surface.grid.columns.phone;
        ok(p.min.w <= cols, `${surface.id}/${p.id} minimum fits the phone grid`);
        if (p.pressed) ok(p.min.w * surface.grid.cell_px.phone >= 44 && p.min.h * surface.grid.cell_px.phone >= 44, `${surface.id}/${p.id} pressed minimum is at least 44 px`);
    }
    // The layout is data only: no URL or markup may appear in a value a layout stores.
    const layoutText = fs.readFileSync(path.join(ROOT, 'fixtures/ui.layout/valid/phone-controls.json'), 'utf8');
    ok(!/https?:\/\/|<[a-z]/i.test(layoutText), 'ui.layout carries no URL or markup');
    // A suggestion says what it could not do rather than carrying an unchecked layout.
    const suggestion = contracts.validate('ui.layout-suggestion@1', JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/ui.layout-suggestion/valid/suggestion.json'), 'utf8')));
    ok(suggestion.valid, 'ui.layout-suggestion accepts a validated arrangement with its reasons and receipt');
    ok(!contracts.validate('ui.layout-suggestion@1', { ok: true, layout: null, summary: 'x', reasons: [] }).valid, 'a successful suggestion must carry a layout');
    // The event names the change and the layout revision; no account data is in the payload.
    const changed = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.layout.changed/valid/activated.json'), 'utf8'));
    ok(!('subject' in changed) && !('author' in changed) && !('parts' in changed), 'network.layout.changed carries no account data or layout contents');
}

// ── Manifests ────────────────────────────────────────────────────────────
const serviceIds = new Set(services.manifests.map(m => m.id));
for (const m of services.manifests) {
    const r = contracts.validate('registry.service-manifest@1', m);
    ok(r.valid, `service manifest ${m.id}: ${JSON.stringify(r.errors)}`);
    for (const cap of m.capabilities) ok(capabilities.get(cap) && capabilities.get(cap).owner === m.id, `${m.id} lists ${cap}, which exists and is owned by it`);
}
for (const cap of capabilities.manifests) {
    const r = contracts.validate('capabilities.capability@1', cap);
    ok(r.valid, `capability ${cap.id}: ${JSON.stringify(r.errors)}`);
    ok(serviceIds.has(cap.owner), `${cap.id} owner ${cap.owner} is a registered service`);
    ok(['planned', 'retired'].includes(cap.status) || services.get(cap.owner).capabilities.includes(cap.id), `${cap.owner} manifest lists served ${cap.id}`);
    if (cap.status === 'retired') ok(!services.get(cap.owner).capabilities.includes(cap.id), `${cap.owner} no longer offers retired ${cap.id}`);
    for (const k of ['inputSchema', 'outputSchema']) if (cap[k]) ok(contracts.resolve(cap[k]), `${cap.id} ${k} resolves`);
    ok(cap.status !== 'active' || cap.implementedBy.length > 0, `active ${cap.id} names the route that implements it`);
}
// Owner settings (AI Exchange D11, S1): one internal config capability per service, on
// openvibe-shared/config's admin routes. Only Network's admin proxy, acting for the owner, holds
// them; they are never grantable to apps. Network uses its own admin config routes, not the proxy.
// 0.311.0 (the owner's Setup tab): the config admin routes gained POST /internal/config/:namespace/test/:key
// (openvibe-shared 4.125.0's test hook), and eight more services that hold an owner input are reachable. Seven of
// them now mount the routes and are active and listed in their service manifest; Media is still planned until it does.
const CONFIG_ROUTES = ['GET /internal/config', 'GET|POST /internal/config/:namespace', 'PUT|DELETE /internal/config/:namespace/secrets/:key', 'POST /internal/config/:namespace/test/:key'];
for (const svc of ['ai', 'billing', 'services', 'watch', 'bench', 'report', 'host', 'codes', 'actor', 'chat', 'connect', 'deals', 'work', 'sources', 'design', 'domains', 'media']) {
    const c = capabilities.get(`${svc}.config.manage`);
    ok(c && c.owner === svc && c.status === 'active' && c.visibility === 'internal', `${svc}.config.manage is an active internal capability`);
    ok(JSON.stringify(c.implementedBy) === JSON.stringify(CONFIG_ROUTES), `${svc}.config.manage names the config routes`);
    ok(/Only Network's admin proxy, acting for the owner, holds this capability/.test(c.description) && /never grantable to apps/.test(c.description), `${svc}.config.manage says who holds it and that an app never does`);
}
// media.config.manage became active in 0.423.0 (Media serves /internal/config, Media #441).
ok(!capabilities.get('network.config.manage'), 'network uses its own admin config routes, not the proxy capability');
// Developer-app events (v0.28, ADR-014): grantable to apps, owned by Events, project-scoped. The
// existing service-level events.* capabilities stay internal.
for (const id of ['events.app.publish', 'events.app.read', 'events.app.subscribe']) {
    const c = capabilities.get(id);
    ok(c && c.owner === 'events' && c.visibility === 'public' && c.status === 'active' && c.resourceConstraints.includes('project'), `${id} is a public, active, project-scoped Events capability`);
}
for (const id of ['events.event.publish', 'events.event.read', 'events.subscription.manage', 'events.delivery.admin']) {
    ok(capabilities.get(id).visibility === 'internal', `${id} stays internal`);
}
{
    // An app event keeps source and event_type inside the envelope's existing patterns.
    const env = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/events.event-envelope/valid/app-event.json'), 'utf8'));
    ok(contracts.validate('events.event-envelope@1', { ...env, source: `app-${'01JAB2C3D4E5F6G7H8J9K0MNPS'.toLowerCase()}` }).valid, 'app-<lowercased ULID> is a valid source');
    ok(!contracts.validate('events.event-envelope@1', { ...env, source: 'app:app_01JAB2C3D4E5F6G7H8J9K0MNPS' }).valid, 'the raw app subject is not a valid source');
}

// ── Event payload contracts (v0.30, ADR-026) ─────────────────────────────
// A payload contract is named after its event type; its major is the envelope `version`; its owner
// is the producer, which lists the type in eventsProduced. Every valid fixture rides in a valid
// envelope, and a tombstone never passes for a live payload.
{
    const payloads = contracts.catalog.filter(c => c.schema.startsWith('events/payloads/'));
    ok(payloads.length >= 40, `event payload contracts present (${payloads.length})`);
    const tombstone = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/events.tombstone-payload/valid/chat.json'), 'utf8'));
    for (const c of payloads) {
        const major = Number(c.version.split('.')[0]);
        ok(c.schema === `events/payloads/${c.id}.v${major}.json`, `${c.id} lives at events/payloads/<event_type>.v<major>.json`);
        ok(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,}$/.test(c.id), `${c.id} is an event type`);
        ok(services.get(c.owner) && (c.status === 'retired' || services.get(c.owner).eventsProduced.includes(c.id)), `${c.owner} manifest lists current ${c.id} in eventsProduced`);
        ok(['active', 'planned', 'retired'].includes(c.status), `${c.id} status ${c.status}`);
        if (c.status === 'retired') ok(!services.get(c.owner).eventsProduced.includes(c.id), `${c.owner} no longer produces retired ${c.id}`);
        const s = contracts.schema(c.id);
        ok((s.type === 'object' || s.$ref || s.allOf) && s.title.endsWith('Payload'), `${c.id} is an object payload schema`);
        if (s.properties && s.properties.redacts) ok(s.properties.redacts.$ref === '../redaction-directive.v1.json', `${c.id} redacts uses events.redaction-directive@1`);
        ok(!contracts.validate(c.id, tombstone).valid, `${c.id}: a tombstone is not a valid payload (check payload.redacted first)`);
        const dir = path.join(ROOT, 'fixtures', c.id, 'valid');
        for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) {
            const payload = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
            const env = { event_id: ids.newId('event'), event_type: c.id, version: major, source: c.owner, actor: { type: 'service', id: c.owner }, timestamp: new Date().toISOString(), subject: { type: 'x', id: '1' }, payload };
            ok(contracts.validate('events.event-envelope@1', env).valid, `${c.id} valid/${f} fits in an envelope`);
            ok(contracts.validate(`${env.event_type}@${env.version}`, env.payload).valid, `${c.id} resolves as <event_type>@<version>`);
        }
    }
    // Every event type a manifest produces and consumes is well formed; consumed types have a producer.
    const produced = new Map();
    // ai.activity is the one shared rollup feed: AI, Blog, Bot, Live and Media each emit their own
    // site/kind counts into it (plan-ai-activity-1217), so it alone may have several producers.
    const MULTI_PRODUCER = new Set(['ai.activity']);
    for (const m of services.manifests) for (const t of m.eventsProduced) { ok(!produced.has(t) || MULTI_PRODUCER.has(t), `${t} has one producer`); produced.set(t, m.id); }
    const matches = (pattern, t) => new RegExp(`^${pattern.split('.').map(s => (s === '*' ? '[a-z0-9_]+' : s)).join('\\.')}$`).test(t);
    for (const m of services.manifests) for (const t of m.eventsConsumed) ok([...produced.keys()].some(p => matches(t, p)), `${m.id} consumes ${t}, which some manifest produces`);

    // payload.redacts: what Chat sends, and what Events refuses (403/422 are Events' answers).
    const del = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/chat.message.deleted/valid/two-messages.json'), 'utf8'));
    ok(contracts.validate('events.redaction-directive@1', del.redacts).valid, 'chat.message.deleted carries a valid directive');
    ok(JSON.stringify(del.redacts.subject_ids) === JSON.stringify(del.message_ids.map(String)), 'Chat redacts exactly the deleted ids');
    ok(!contracts.validate('chat.message.deleted@1', { message_ids: del.message_ids }).valid, 'chat.message.deleted without redacts fails');
    const D = (v) => contracts.validate('events.redaction-directive@1', v).valid;
    ok(D({ event_ids: ['evt_01JAB2C3D4E5F6G7H8J9K0MNPQ'], subject_type: 'post', subject_ids: ['p1'] }), 'both forms together pass');
    ok(!D({ subject_ids: ['1'] }) && !D({ subject_type: 'post' }), 'subject_type and subject_ids go together');
    ok(!D({ event_ids: Array.from({ length: 1001 }, () => ids.newId('event')) }), 'more than 1000 ids fail');
    ok(!D({ event_ids: ['evt_1'] }) && !D({ subject_type: 'Chat Message', subject_ids: ['1'] }), 'bad ids and subject types fail');
    ok(!contracts.validate('events.tombstone-payload@1', { redacted: false, redacted_at: tombstone.redacted_at, redacted_by: 'x' }).valid, 'a tombstone is redacted: true');
}

// ── Channel/owner lineage resolver (v0.32, roadmap D20) ─────────────────
// A display name never resolves anything, every resolved answer says which input decided and how
// sure it is, and an unresolved answer carries no channel.
{
    const cap = capabilities.get('live.lineage.resolve');
    ok(cap && cap.owner === 'live' && cap.visibility === 'internal' && cap.inputSchema === 'lineage.resolve-request@1' && cap.outputSchema === 'lineage.resolution@1', 'live.lineage.resolve is Live-internal and names the lineage contracts');
    const Q = (v) => contracts.validate('lineage.resolve-request@1', v).valid;
    const A = (v) => contracts.validate('lineage.resolution@1', v).valid;
    const channel = { id: '12', slug: 'alice', owner_subject: null };
    const resolved = { status: 'resolved', channel, resolved_by: 'slug', rule: 'explicit_slug', confidence: 'exact' };
    ok(Q({ display_name: 'Alice' }), 'a request holding only a display name is well formed, so it gets an explicit answer');
    ok(!Q({ slug: 'Alice Smith' }) && !Q({ slug: 'alice/garage/extra' }), 'a display name is not a slug; nesting is one level');
    ok(A({ status: 'unresolved', reason: 'display_name_only' }), 'display_name_only is an unresolved reason');
    ok(!A({ ...resolved, resolved_by: 'display_name' }), 'a display name can never be what resolved');
    for (const confidence of ['exact', 'derived', 'legacy_map']) ok(A({ ...resolved, confidence }), `confidence ${confidence}`);
    ok(!A({ ...resolved, reason: 'conflict' }), 'a resolved answer has no reason');
    for (const k of ['channel', 'resolved_by', 'rule', 'confidence']) ok(!A({ ...resolved, [k]: undefined }), `a resolved answer needs ${k}`);
    for (const reason of ['no_input', 'display_name_only', 'not_found', 'conflict', 'ambiguous', 'source_unavailable']) ok(A({ status: 'unresolved', reason }), `unresolved: ${reason}`);
    ok(!A({ status: 'unresolved', reason: 'not_found', resolved_by: 'slug' }) && !A({ status: 'unresolved', reason: 'conflict', confidence: 'exact' }), 'an unresolved answer names no decider');
    const inputs = Object.keys(contracts.schema('lineage.resolve-request').properties).filter(k => k !== 'display_name').sort();
    const res = contracts.schema('lineage.resolution').properties;
    ok(JSON.stringify([...res.resolved_by.enum].sort()) === JSON.stringify(inputs), 'resolved_by names exactly the request inputs, never display_name');
    ok(JSON.stringify([...res.checked.items.properties.input.enum].sort()) === JSON.stringify([...inputs, 'display_name'].sort()), 'checked reports every request field, display_name included');
}

// ── Producers' payloads added in v0.32 (Tips moderation, Media jobs, Live, user modules) ──
{
    // Media: one contract per server/events.js JOB_TRANSITIONS entry; the payload is the event projection queue.jobEvent,
    // every field always present. The tenant's params, result, error text, idempotency key and user ids stay behind GET the job.
    const status = { proposed: 'proposed', queued: 'queued', started: 'running', retrying: 'queued', succeeded: 'succeeded', failed: 'failed', cancelled: 'cancelled' };
    const jobFields = ['id', 'app_id', 'object_id', 'type', 'status', 'attempts', 'max_attempts', 'error_code', 'cancel_requested', 'has_result',
        'run_after', 'decided_at', 'created_at', 'updated_at', 'started_at', 'finished_at'];
    const jobTimes = jobFields.filter(k => k === 'run_after' || k.endsWith('_at'));
    for (const [t, st] of Object.entries(status)) {
        const s = contracts.schema(`media.job.${t}`);
        ok(s.properties.status.const === st, `media.job.${t} carries status ${st}`);
        ok(JSON.stringify([...s.required].sort()) === JSON.stringify(Object.keys(s.properties).sort()), `media.job.${t} requires every field it names`);
        ok(JSON.stringify(Object.keys(s.properties)) === JSON.stringify(jobFields) && s.additionalProperties === false, `media.job.${t} is exactly the event projection`);
        ok(['params', 'result', 'error', 'idempotency_key', 'created_by', 'decided_by', 'owner_user_id', 'checkpoint'].every(k => !(k in s.properties)), `media.job.${t} leaves the tenant's data out`);
        ok(jobTimes.every(k => s.properties[k].type === 'null' || (s.properties[k].format === 'date-time' && /Z\$$/.test(s.properties[k].pattern))), `media.job.${t} times are ISO 8601 UTC or null`);
        const outcome = ['succeeded', 'failed', 'cancelled'].includes(t);
        ok(s.properties.finished_at.type === (outcome ? 'string' : 'null'), `media.job.${t} has finished_at ${outcome ? 'always' : 'never'}`);
    }
    const sqliteTime = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/media.job.queued/valid/thumbnail.json'), 'utf8'));
    ok(!contracts.validate('media.job.queued@1', { ...sqliteTime, created_at: '2026-09-23 18:02:11' }).valid, 'a SQLite time is not a media.job time');
    // Live: live.stream.ended is live.stream.started plus ended_at and duration_seconds.
    const started = contracts.schema('live.stream.started'), ended = contracts.schema('live.stream.ended');
    ok(JSON.stringify(Object.keys(ended.properties)) === JSON.stringify([...Object.keys(started.properties), 'ended_at', 'duration_seconds', 'dataset_eligible', 'stats']), 'live.stream.ended = started + ended_at, duration_seconds, dataset_eligible, stats');
    ok(JSON.stringify(ended.properties.channel) === JSON.stringify(started.properties.channel), 'both stream events describe the channel the same way');
    ok(ended.properties.dataset_eligible.type === 'boolean', 'dataset_eligible is the producer-verified boolean');
    // Tips: the moderation capability announces its outcome; an erasure takes back the interaction's earlier events.
    const mod = capabilities.get('tips.interaction.moderate');
    ok(mod && mod.owner === 'tips' && mod.events.includes('tips.interaction.moderated'), 'tips.interaction.moderate announces tips.interaction.moderated');
    const erased = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/tips.interaction.erased/valid/erased.json'), 'utf8'));
    ok(erased.redacts.subject_type === 'interaction' && JSON.stringify(erased.redacts.subject_ids) === JSON.stringify([erased.interaction_id]), 'tips.interaction.erased redacts the interaction');
    // User modules: a deleted record never carries values; chat.preferences belongs to Chat since the Wave 6 cutover.
    const M = (v) => contracts.validate('network.module.updated@1', v).valid;
    const upd = { owner: { type: 'user', id: ids.newId('user') }, namespace: 'live.profile', namespace_owner: 'live', schema_version: 1, revision: 2, change: 'updated', reason: 'write', keys: ['followers'], public: { followers: 1 } };
    ok(M(upd) && !M({ ...upd, change: 'deleted', reason: 'delete' }), 'network.module.updated: public values only on a record that still exists');
    ok(!M({ ...upd, merged_from: upd.owner }) && M({ ...upd, change: 'created', reason: 'subject_merged', merged_from: { type: 'guest', id: ids.newId('guest') } }), 'merged_from only on a record moved by a merge');
    ok(contracts.modules.get('chat.preferences').owner === 'chat' && services.get('chat').namespacesOwned.includes('chat.preferences'), 'chat.preferences is owned by chat, and its manifest says so');
}

// ── Tools platform API (v0.33, ADR-027) ──────────────────────────────────
// The descriptor says how every tool may be called; the run API, the SDK and the docs read it. What
// JSON Schema can hold is in tools.tool@1 (and its invalid fixtures); what depends on the id is in
// contracts.tools.checkDescriptor, which the Tools registry runs over every descriptor.
{
    const { tools } = contracts;
    const fixture = (id, kind, f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', id, kind, f), 'utf8'));
    const valid = fs.readdirSync(path.join(ROOT, 'fixtures/tools.tool/valid')).filter(f => f.endsWith('.json')).map(f => fixture('tools.tool', 'valid', f));
    const byId = Object.fromEntries(valid.map(d => [d.id, d]));
    const { png, dns, port, yt } = byId;
    const T = (d) => contracts.validate('tools.tool@1', d).valid;
    const D = (d) => tools.checkDescriptor(d).valid;
    for (const d of valid) ok(D(d), `${d.id} passes checkDescriptor: ${JSON.stringify(tools.checkDescriptor(d).errors)}`);

    // api false never has a run endpoint, api true always has its own.
    for (const d of valid) ok(d.api ? d.run && d.run.path === `/api/v1/tools/${d.id}/run` && d.input !== null : d.run === null, `${d.id}: run exists exactly when api is true`);
    ok(yt.api === false && !T({ ...yt, run: { method: 'POST', path: '/api/v1/tools/yt/run', job: null } }), 'yt is page-only: no run endpoint (ADR-027)');
    ok(!D({ ...dns, run: { ...dns.run, path: '/api/v1/tools/whois/run' } }), 'run.path is the tool\'s own');
    ok(!D({ ...dns, run: { ...dns.run, legacy: ['POST /api/v1/tools/dns/run'] } }), 'legacy lists older routes, never the run API');
    ok(!D({ ...dns, input: { $ref: 'https://openvibe.tools/api/v1/tools/whois/schema#/$defs/input' } }), 'an input $ref points at the tool\'s own schema');
    ok(!D({ ...dns, input: { $ref: 'https://openvibe.tools/api/v1/tools/dns/schema#/$defs/output' } }), 'an input $ref points at $defs/input');
    ok(!D({ ...png, files: { ...png.files, min: 2, max: 1 } }), 'files.min <= files.max');
    // Execution: only job tools name a job, and a file result always comes from one.
    for (const d of valid) ok(!d.run || (d.execution === 'job') === !!d.run.job, `${d.id}: names a job exactly when it runs as one`);
    for (const d of valid) ok(!d.api || !['file', 'files'].includes(d.output.kind) || d.execution === 'job', `${d.id}: file output through the API comes from a job`);
    ok(JSON.stringify(tools.jobInput(png, { format: 'jpg', tool: 'crop', width: 10 })) === '{"format":"png","tool":"convert","width":10}', 'a job tool\'s operation and preset win over the caller\'s input');
    ok(tools.jobInput(dns, {}) === null, 'an inline tool submits no job');

    // Egress and auth: a tool that fetches for anonymous callers throttles per target; probes are never anonymous.
    for (const d of valid) if (d.egress) ok(!d.auth.anonymous || d.limits.perTargetPerMinute > 0, `${d.id}: egress needs a non-anonymous caller or a per-target throttle`);
    for (const d of valid) if (d.auth.capability === 'tools.net.probe') ok(d.egress && !d.auth.anonymous, `${d.id}: a probe fetches and is never anonymous`);
    ok(T({ ...dns, auth: { anonymous: false, capability: 'tools.tool.run' }, limits: { timeoutMs: 10000 } }), 'a signed-in-only egress tool may leave the per-target throttle out');
    ok(!T({ ...port, auth: { anonymous: false, capability: 'tools.tool.run' }, execution: 'client' }) && !T({ ...byId.jsonminify, egress: true, limits: { timeoutMs: 1, perTargetPerMinute: 1 } }), 'a client tool never fetches');
    for (const q of ['tools-free', 'tools-anon-run', 'tools-paid-job', 'tools-user', 'tools-pro']) ok(!D({ ...dns, quotaClass: q }), `quota class ${q} names a tier, not the work`);
    for (const d of valid) ok(d.quotaClass.startsWith('tools-') && Number.isInteger(d.cost) && d.cost >= 1, `${d.id}: quota class and cost`);

    // Capabilities: the descriptor names exactly the run capabilities, and they answer the run contracts.
    const capEnum = [...contracts.schema('tools.tool').properties.auth.properties.capability.enum].sort();
    ok(JSON.stringify(capEnum) === '["tools.net.probe","tools.tool.run"]', 'auth.capability is tools.tool.run or tools.net.probe');
    for (const id of capEnum) {
        const c = capabilities.get(id);
        ok(c && c.owner === 'tools' && c.inputSchema === 'tools.run-request@1' && c.outputSchema === 'tools.run@1' && c.implementedBy.some(r => r.startsWith('POST /api/v1/tools/:id/run')), `${id} is the run API`);
    }
    const [readCap, runCap, probeCap] = ['tools.tool.read', 'tools.tool.run', 'tools.net.probe'].map(id => capabilities.get(id));
    ok(readCap.visibility === 'public' && readCap.quotaClass === 'tools-read' && readCap.outputSchema === 'tools.tool-read-result@1' && JSON.stringify(contracts.schema('tools.tool-read-result').anyOf.slice(0, 2)) === JSON.stringify([{ $ref: 'tool-list.v1.json' }, { $ref: 'tool.v1.json' }]) && ['GET /api/v1/tools', 'GET /api/v1/tools/:id', 'GET /api/v1/tools/:id/schema'].every(r => readCap.implementedBy.includes(r)), 'tools.tool.read: public registry routes');
    ok(runCap.visibility === 'public' && runCap.quotaClass === 'tools-run', 'tools.tool.run is public');
    ok(probeCap.visibility === 'partner' && probeCap.quotaClass === 'tools-probe', 'tools.net.probe is partner: staff-set allowances only, never a default one');
    const jobCreate = capabilities.get('tools.job.create');
    ok(['POST /api/v1/jobs/:id/retry', 'PUT|DELETE /api/v1/jobs/:id/references/:ref'].every(r => jobCreate.implementedBy.includes(r)) && jobCreate.inputSchema === 'tools.job-create-request@1' && contracts.schema('tools.job-create-request').anyOf[0].$ref === 'job-request.v1.json', 'tools.job.create covers submit (tools.job-request@1), retry and references');
    ok(['tools.job.create', 'tools.job.cancel'].every(id => capabilities.get(id).outputSchema === 'tools.job@1') && capabilities.get('tools.job.read').outputSchema === 'tools.job-read-result@1' && contracts.schema('tools.job-read-result').anyOf[0].$ref === 'job.v1.json', 'the job capabilities answer tools.job@1 (reads also serve result files)');
    const svc = services.get('tools');
    ok(svc.ready === '/api/ready' && ['tools.tool.read', 'tools.tool.run', 'tools.net.probe'].every(c => svc.capabilities.includes(c)), 'the tools manifest lists the registry and run capabilities and its ready path');
    for (const t of ['created', 'started', 'succeeded', 'failed']) ok(contracts.resolve(`tools.job.${t}`).status === 'active', `tools.job.${t} is emitted (active)`);

    // Runs and jobs agree: a run's result files are the job's, one idempotency rule, one job type pattern.
    const job = contracts.schema('tools.job'), run = contracts.schema('tools.run'), req = contracts.schema('tools.run-request'), jreq = contracts.schema('tools.job-request');
    ok(JSON.stringify(job.properties.result.properties.files.items) === JSON.stringify(run.oneOf[0].properties.result.properties.files.items), 'a run\'s result files are exactly the job\'s');
    ok(req.properties.idempotency_key.pattern === jreq.properties.idempotency_key.pattern, 'runs and jobs take the same Idempotency-Key');
    const typeRe = job.properties.type.pattern;
    ok([jreq.properties.type.pattern, contracts.schema('tools.tool').properties.run.properties.job.properties.type.pattern, contracts.schema('tools.job.created').properties.type.pattern].every(p => p === typeRe), 'one job type pattern everywhere');
    const done = fixture('tools.job', 'valid', 'succeeded-media-referenced.json');
    ok(contracts.validate('tools.run@1', { state: 'succeeded', tool: done.tool, result: done.result, took_ms: 3000, job: done }).valid, 'a succeeded job\'s result is a run result');
    const payloadFile = Object.keys(contracts.schema('tools.job.succeeded').properties.result.properties.files.items.properties).filter(k => k !== 'index');
    ok(payloadFile.every(k => k in job.properties.result.properties.files.items.properties), 'the tools.job.succeeded event carries a subset of what the job shows its owner');
    ok(!contracts.validate('tools.job@1', { ...done, result: { ...done.result, files: [{ ...done.result.files[0], _path: '/x' }] } }).valid, 'a job never shows server paths');

    // The registry list: every descriptor checked, ids and hosts unique, counts honest.
    const list = fixture('tools.tool-list', 'valid', 'four-tools.json');
    ok(tools.checkList(list).valid, `the list fixture passes checkList: ${JSON.stringify(tools.checkList(list).errors)}`);
    ok(list.tools.every(d => !d.input || d.input.$ref) && list.tools.every(d => !d.output.schema || d.output.schema.$ref), 'the list carries schemas as $ref');
    ok(!tools.checkList({ ...list, count: 5 }).valid, 'count is the number of tools listed');
    ok(!tools.checkList({ ...list, tools: [...list.tools, list.tools[0]], count: list.tools.length + 1 }).valid, 'a tool is listed once');
    ok(!tools.checkList({ ...list, tools: [list.tools[0], { ...list.tools[1], hosts: [list.tools[0].hosts[0]] }], count: 2, families: undefined }).valid, 'a host belongs to one tool');
    ok(!tools.checkList({ ...list, families: [{ id: 'img', name: 'Image Tools', count: 2 }] }).valid, 'family counts are honest');
    ok(!tools.checkList({ ...list, tools: [{ ...list.tools[0], run: { ...list.tools[0].run, path: '/api/v1/tools/jpg/run' } }], count: 1, families: undefined }).valid, 'checkList applies checkDescriptor to every tool');

    // v0.33.1: keywords and examples are optional, so a v0.33.0 descriptor stays valid; every example
    // runs as it says (checkDescriptor checks its input when the input schema is embedded).
    const bare = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== 'keywords' && k !== 'examples'));
    for (const d of valid) ok(D(bare(d)), `${d.id}: a descriptor without keywords or examples (v0.33.0) is still valid`);
    ok(valid.some(d => d.keywords && d.keywords.length) && valid.some(d => d.examples && d.input && !d.input.$ref), 'valid fixtures carry keywords and examples with an embedded input');
    ok(list.tools.some(d => d.keywords), 'the list carries keywords, which ?q= matches');
    const pngBad = tools.checkDescriptor({ ...png, examples: [{ input: { compressionLevel: 12 } }] });
    ok(!pngBad.valid && pngBad.errors.some(e => e.path === '/examples/0/input/compressionLevel'), `an example whose input the tool's schema refuses fails, pointing at it: ${JSON.stringify(pngBad.errors)}`);
    ok(!D({ ...byId.jsonminify, examples: [{ input: {} }] }), 'an example missing a required input field fails');
    ok(!D({ ...byId.jsonminify, examples: [{ input: { text: '[]', extra: 1 } }] }), 'an example with a field the input schema does not allow fails');
    ok(D({ ...dns, examples: [{ input: { anything: true } }] }), 'an input given as $ref cannot be checked here, so its examples pass (the Tools registry checks them with the schema embedded)');
    ok(!D({ ...byId.jsonminify, limits: { ...byId.jsonminify.limits, maxInputBytes: 20 }, examples: [{ input: { text: 'x'.repeat(40) } }] }), 'an example fits limits.maxInputBytes');
    ok(!D({ ...png, examples: [{ input: {}, files: [] }] }) && !D({ ...png, examples: [{ input: {}, files: [{ mime: 'image/png' }, { mime: 'image/png' }] }] }), 'example files fit files.min and files.max');
    ok(D({ ...png, examples: [{ input: {}, files: [{ mime: 'image/heic' }] }] }) && !D({ ...png, examples: [{ input: {}, files: [{ mime: 'text/plain' }] }] }), 'example files are types files.accept allows (image/* takes image/heic)');
    ok(!D({ ...dns, examples: [{ input: {}, files: [{ mime: 'text/plain' }] }] }), 'a tool that takes no files has no example files');
    ok(!T({ ...yt, examples: [{ input: {} }] }), 'a tool without an API has no examples');
    ok(!T({ ...png, examples: [{ title: 'no input' }] }) && !T({ ...png, examples: [{ input: {}, output: {} }] }), 'each example is an input, with an optional title and files');
    ok(!T({ ...png, keywords: ['png', 'png'] }) && !T({ ...png, keywords: [''] }) && !T({ ...png, keywords: ['trailing '] }) && T({ ...byId.png, keywords: ['curl -I online'] }), 'keywords are unique, trimmed, non-empty phrases');
    const bogus = tools.checkDescriptor({ ...byId.jsonminify, input: { type: 'object', properties: { text: { type: 'nope' } } }, examples: [{ input: { text: 'x' } }] });
    ok(!bogus.valid && bogus.errors.some(e => e.path === '/input'), 'an embedded input schema that does not compile is reported when there are examples to check');
    ok(D({ ...byId.jsonminify, input: { ...byId.jsonminify.input, $id: 'https://openvibe.tools/api/v1/tools/jsonminify/schema' }, examples: [{ input: { text: '{}' } }] }) && D({ ...byId.port, input: { ...byId.port.input, $id: 'https://openvibe.tools/api/v1/tools/jsonminify/schema' }, examples: [{ input: { host: 'a.example', ports: [1] } }] }), 'input schemas that carry the same $id do not clash');

    // v0.33.1: the registry is served (tools.tool.read active); the run API and probes are not yet.
    ok(readCap.status === 'active' && runCap.status === 'active' && probeCap.status === 'active', 'tools.tool.read, tools.tool.run and tools.net.probe are active (the run API shipped in Tools 5ac8309, 2026-09-24)');
    const statuses = contracts.schema('tools.tool').properties.status.enum;
    ok(!statuses.includes('planned') && /no planned status/.test(contracts.schema('tools.tool').description) && /planned placeholders are not tools and are not listed/.test(contracts.schema('tools.tool-list').description), 'there is no planned status: planned entries are not tools, and the contracts say so');

    // Problem codes Tools emits, listed where the routes that answer them are described.
    const codeRe = new RegExp(contracts.schema('errors.problem').properties.code.pattern);
    const said = [
        ...['tools.tool', 'tools.tool-list', 'tools.run-request', 'tools.run', 'tools.job', 'tools.job-request'].map(id => JSON.stringify(contracts.schema(id))),
        ...['tools.tool.read', 'tools.tool.run', 'tools.job.create'].map(id => capabilities.get(id).description),
    ].join('\n');
    const codes = { 'tools.unavailable': 503, 'tools.pdf.too_many_pages': 413, 'tools.pdf.wrong_password': 422, 'tools.query.invalid': 400, 'tools.tool.not_found': 404, 'tools.quota.exceeded': 429, 'tools.busy': 503 };
    for (const [code, status] of Object.entries(codes)) {
        ok(codeRe.test(code) && contracts.validate('errors.problem@1', { type: `https://openvibe.network/problems/${code}`, title: 'x', status, code }).valid, `${code} is a valid problem code`);
        ok(said.includes(`${status} ${code}`), `${status} ${code} is listed in the Tools contracts`);
    }
    for (const id of ['tools.run-request', 'tools.job-request']) {
        const text = contracts.schema(id).description;
        ok(/tools\.quota\.exceeded \(Retry-After;/.test(text) && /503 tools\.busy \(Retry-After;/.test(text), `${id}: tools.quota.exceeded and tools.busy carry Retry-After`);
    }
}

// ── Payload contracts added in v0.34.0 (News, Reviews, Coupons, Deals, Trade, Games, Media) ──
// Every event these producers list has a payload contract; Search documents are index-document@1
// with the owner fixed; Media's object events carry identity and state only.
{
    for (const svc of ['news', 'reviews', 'coupons', 'deals', 'trade', 'games']) {
        for (const t of services.get(svc).eventsProduced) ok(contracts.catalog.some(c => c.id === t && c.owner === svc), `${t} has a payload contract owned by ${svc}`);
    }
    for (const c of contracts.catalog.filter(x => /\.index_document\.upserted$/.test(x.id))) {
        const s = contracts.schema(c.id);
        if (s.$ref) ok(s.$ref === '../../search/index-document.v1.json', `${c.id} is a search.index-document@1`);   // sources (v0.18): any owner
        else ok(s.allOf && s.allOf[0].$ref === '../../search/index-document.v1.json' && s.allOf[1].properties.owner.const === c.owner && s.allOf[1].properties.deleted.const === false, `${c.id} is a search.index-document@1 owned by ${c.owner}`);
        const del = contracts.schema(c.id.replace(/upserted$/, 'deleted'));
        ok(JSON.stringify([...del.required].sort()) === '["id","revision","type"]' && del.additionalProperties === false, `${c.id.replace(/upserted$/, 'deleted')} is a { type, id, revision } tombstone`);
    }
    const objDel = contracts.schema('media.object.deleted'), objVis = contracts.schema('media.object.visibility_changed');
    const leaks = ['title', 'description', 'metadata', 'owner_subject', 'owner_user_id', 'owner_app', 'namespace', 'key', 'storage_key', 'bucket', 'provider', 'size_bytes', 'content_hash', 'path'];
    for (const s of [objDel, objVis]) ok(s.additionalProperties === false && leaks.every(k => !(k in s.properties)) && JSON.stringify([...s.required].sort()) === JSON.stringify(Object.keys(s.properties).sort()), `${s.title}: identity and state only, every field always present`);
    ok(JSON.stringify(objVis.properties.visibility.enum) === JSON.stringify(objVis.properties.previous_visibility.enum), 'visibility and previous_visibility take the same values');
    const vis = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/media.object.visibility_changed/valid/clip-made-private.json'), 'utf8'));
    for (const v of objVis.properties.visibility.enum) ok(!contracts.validate('media.object.visibility_changed@1', { ...vis, visibility: v, previous_visibility: v }).valid, `visibility_changed never repeats the value (${v})`);
    ok(services.get('media').eventsProduced.includes('media.object.deleted') && services.get('media').eventsProduced.includes('media.object.visibility_changed'), 'the media manifest lists its object events');
}

// ── Media placement events (PR #18 follow-up): replicas and provider transitions ──
// OpenVibe.Events gates a service's event_type to a prefix that starts with its source key
// (OpenVibe.Events server/config.js sourcePrefixes), so a provider.* type can never be published by
// source media: both provider events are media.provider.*. Every type here is emitted by Media's
// placement outbox today, and each carries only the decision, never the object's bytes or metadata.
{
    const placement = ['media.replica.requested', 'media.replica.ready', 'media.replica.draining', 'media.replica.evicted',
        'media.provider.health_degraded', 'media.provider.capacity_warning'];
    for (const id of placement) {
        const c = contracts.catalog.find(x => x.id === id);
        ok(c && c.owner === 'media' && c.status === 'active', `${id} is an active Media payload contract`);
        ok(services.get('media').eventsProduced.includes(id), `the media manifest produces ${id}`);
    }
    // views.milestone is the view store's event (server/views/unified.js); ai.activity is the shared anonymous
    // public-work rollup feed (plan-ai-activity-1217) Media produces for its verified public image work.
    ok(services.get('media').eventsProduced.includes('ai.activity'), 'the media manifest produces ai.activity');
    for (const t of services.get('media').eventsProduced) ok(t.startsWith('media.') || t === 'views.milestone' || t === 'ai.activity', `media produces ${t} inside media.*`);
    const warn = contracts.schema('media.provider.capacity_warning');
    ok(JSON.stringify(warn.properties.classes.items.enum) === JSON.stringify(warn.properties.previous_classes.items.enum), 'capacity_warning names the same class set before and after the loss');
    const replica = contracts.schema('media.replica.ready');
    ok(replica.properties.bytes.type === 'integer' && replica.required.includes('key'), 'replica.ready carries the verified copy and its size');
}

// ── Mod manifest 1.1.0 (v0.34.0, ADR-013 amendment) ──────────────────────
// Read/write grants, billing hooks and dependencies are optional, so every 1.0.0 manifest stays
// valid; the split uses exactly the namespace patterns of the older lists; money goes only through
// Billing/VIP keys, never a price in the manifest.
{
    const fixture = (kind, f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/mods.mod-manifest', kind, f), 'utf8'));
    const M = (v) => contracts.validate('mods.mod-manifest@1', v).valid;
    const s = contracts.schema('mods.mod-manifest');
    ok(contracts.resolve('mods.mod-manifest').version === '1.1.0', 'mods.mod-manifest is 1.1.0');
    const full = fixture('valid', 'market-stall-1.1.json');
    ok(M(full) && full.billingHooks && full.dependencies && full.permissions.readGrants && full.permissions.writeGrants, 'a 1.1.0 manifest with every new field is valid');
    const { billingHooks, dependencies, ...v10 } = full;
    const { readGrants, writeGrants, ...perms10 } = full.permissions;
    ok(M({ ...v10, permissions: perms10 }) && M(fixture('valid', 'town-square.json')), 'a manifest without the 1.1.0 fields (1.0.0) stays valid');
    ok(['billingHooks', 'dependencies'].every(k => !s.required.includes(k)) && !s.properties.permissions.required.some(k => /Grants$/.test(k)), 'the 1.1.0 fields are optional');
    const p = s.properties.permissions.properties;
    for (const k of ['readGrants', 'writeGrants']) ok(p[k].properties.modules.items.pattern === p.modules.items.pattern && p[k].properties.mediaNamespaces.items.pattern === p.mediaNamespaces.items.pattern, `${k} takes the same namespace patterns as modules/mediaNamespaces`);
    ok(s.properties.billingHooks.items.properties.key.pattern === contracts.schema('search.index-document').properties.acl.properties.entitlements.items.pattern, 'a billing hook key is an entitlement key as Search and VIP write it');
    ok(JSON.stringify(s.properties.billingHooks.items.properties.kind.enum) === '["entitlement","checkout"]' && !M({ ...full, billingHooks: [{ ...full.billingHooks[1], amount_cents: 499 }] }), 'a billing hook checks an entitlement or opens a platform checkout; it never carries a price');
    ok(!M({ ...full, dependencies: [{ id: full.id }] }) && M({ ...full, dependencies: [{ id: full.dependencies[0].id, version: '*', optional: false }] }), 'a dependency names a mod and a range');
    const adr = fs.readFileSync(path.join(ROOT, 'docs/adr/ADR-013-mod-manifest.md'), 'utf8');
    ok(/Package signing/.test(adr) && /Review process/.test(adr) && /open decisions for the owner/.test(adr) && /Monetization only through Billing/.test(adr), 'ADR-013 names signing and review as open owner decisions and monetization through Billing');
}

// ── Staff capability map (v0.34.0, W1 D7, ADR-022) ───────────────────────
// Network owns the roles and issues staff capabilities as claims; services check a capability, not
// a role name. Roles are ordered, a higher role holds everything below it, non-staff roles hold
// nothing, secrets and money are the owner's alone, and channel powers stay local.
{
    const { staff } = contracts;
    const map = staff.map;
    const r = contracts.validate('policy.staff-role-map@1', map);
    ok(r.valid, `manifests/policy/staff-roles.json is a policy.staff-role-map@1: ${JSON.stringify(r.errors)}`);
    ok(JSON.stringify(staff.roles) === '["user","streamer","global_mod","admin","owner"]', 'roles: user < streamer < global_mod < admin < owner');
    ok(new Set(map.capabilities.map(c => c.id)).size === map.capabilities.length, 'staff capability ids are unique');
    for (const c of map.capabilities) {
        const role = map.roles.find(x => x.id === c.minRole);
        ok(role && role.staff, `${c.id}: minRole ${c.minRole} is a staff role`);
        ok(!capabilities.get(c.id), `${c.id} is not a service capability (staff.* are person claims)`);
        for (const svc of Object.keys(c.gates || {})) ok(serviceIds.has(svc), `${c.id} gates name a registered service (${svc})`);
    }
    for (const x of map.local) ok(!x.id.startsWith('staff.') && serviceIds.has(x.id.split('.')[0]), `local power ${x.id} belongs to a product, not to staff`);
    ok(staff.capabilitiesOf('user').length === 0 && staff.capabilitiesOf('streamer').length === 0, 'user and streamer hold no staff capability');
    for (let i = 1; i < staff.roles.length; i++) {
        const lower = staff.capabilitiesOf(staff.roles[i - 1]), higher = staff.capabilitiesOf(staff.roles[i]);
        ok(lower.every(c => higher.includes(c)), `${staff.roles[i]} holds everything ${staff.roles[i - 1]} holds`);
    }
    ok(staff.capabilitiesOf('owner').length === map.capabilities.length, 'the owner holds every staff capability');
    const ownerOnly = map.capabilities.filter(c => /^staff\.(money|secrets|loyalty)\./.test(c.id) || c.id === 'staff.roles.grant_admin');
    ok(ownerOnly.length >= 5 && ownerOnly.every(c => c.minRole === 'owner'), 'money, secrets, loyalty grants and making admins are owner-only');
    for (const id of ['staff.moderation.chat', 'staff.content.hide', 'staff.users.manage', 'staff.money.freeze']) ok(staff.get(id), `${id} is in the map`);
    // Claims: the owner is role admin plus is_owner; issued staff_caps win; family grants stay inside one area.
    const gm = { role: 'global_mod' }, admin = { role: 'admin' }, owner = { role: 'admin', is_owner: true };
    ok(staff.effectiveRole(owner) === 'owner' && staff.effectiveRole(admin) === 'admin' && staff.effectiveRole({ role: 'nope' }) === 'user' && staff.effectiveRole(null) === 'user', 'effectiveRole: owner claim, role claim, unknown is user');
    ok(staff.can(gm, 'staff.content.hide') && staff.can(gm, 'staff.moderation.chat') && !staff.can(gm, 'staff.users.manage'), 'a global_mod moderates but does not manage accounts');
    ok(staff.can(admin, 'staff.users.manage') && !staff.can(admin, 'staff.money.freeze') && !staff.can(admin, 'staff.secrets.manage'), 'an admin manages accounts but holds no money or secrets');
    ok(staff.can(owner, 'staff.money.freeze') && staff.can('owner', 'staff.roles.grant_admin') && !staff.can({ role: 'owner' }, 'staff.money.freeze') && staff.effectiveRole({ role: 'global_mod', is_owner: true }) === 'global_mod', 'owner is role admin plus the is_owner claim, never a role value or the claim alone');
    ok(staff.can({ role: 'user', staff_caps: ['staff.moderation.*'] }, 'staff.moderation.bans') && !staff.can({ role: 'admin', staff_caps: ['staff.moderation.*'] }, 'staff.users.manage'), 'issued staff_caps win over the role, and a family grant stays in its area');
    ok(!staff.can({ staff_caps: ['staff.*'] }, 'staff.money.freeze') && !staff.can({ staff_caps: ['staff.moderation'] }, 'staff.moderation.chat'), 'there is no staff-wide wildcard, and a prefix without .* grants nothing');
    assert.throws(() => staff.can(owner, 'staff.nope.nope'), /unknown staff capability/);
    ok(JSON.stringify(map.claims) === '{"role":"role","owner":"is_owner","capabilities":"staff_caps","map":"staff_map"}', 'claims: role, is_owner, staff_caps, staff_map');
    // Additions reach tokens issued from an older map through the role (v0.38.0, map 1.1.0).
    const ver = (x) => x.split('.').map(Number).reduce((a, n) => a * 1000 + n, 0);
    ok(map.capabilities.every(c => !c.since || ver(c.since) <= ver(map.version)), 'no capability is newer than the map');
    for (const id of ['staff.content.moderate', 'staff.editorial.manage', 'staff.games.manage']) ok(staff.get(id) && staff.get(id).since === '1.1.0', `${id} arrived in map 1.1.0`);
    const oldAdmin = { role: 'admin', staff_caps: staff.capabilitiesOf('admin').filter(id => !staff.get(id).since) };
    ok(staff.can(oldAdmin, 'staff.editorial.manage') && staff.can({ ...oldAdmin, staff_map: '1.0.0' }, 'staff.games.manage'), 'a token from map 1.0.0 gets 1.1.0 capabilities from its role');
    ok(!staff.can({ ...oldAdmin, staff_map: '1.1.0' }, 'staff.editorial.manage'), 'a token from map 1.1.0 holds only what was issued');
    ok(!staff.can({ role: 'global_mod', staff_caps: ['staff.moderation.chat'] }, 'staff.editorial.manage') && staff.can({ role: 'global_mod', staff_caps: ['staff.moderation.chat'] }, 'staff.content.moderate'), 'the role decides, never more than it holds');
    ok(!staff.can({ role: 'admin', staff_caps: ['staff.moderation.chat'] }, 'staff.users.manage'), 'capabilities from map 1.0.0 still come only from what was issued');
    // Map 1.2.0 (v0.69.0, ADR-029): account-recovery merges are the owner's alone, and reach an owner's older token by role.
    ok(staff.get('staff.identity.merge').since === '1.2.0' && staff.get('staff.identity.merge').minRole === 'owner', 'staff.identity.merge: owner, since 1.2.0');
    ok(staff.can({ role: 'admin', is_owner: true, staff_caps: [], staff_map: '1.1.0' }, 'staff.identity.merge'), 'an owner token (admin + is_owner) from map 1.1.0 merges by role');
    ok(!staff.can({ role: 'admin', staff_caps: staff.capabilitiesOf('admin'), staff_map: '1.2.0' }, 'staff.identity.merge'), 'an admin never merges accounts');
    ok(map.rules.some(x => /never delegated/.test(x)) && map.rules.some(x => /equal or higher/.test(x)) && map.rules.some(x => /owner's account/.test(x)), 'rules: no delegation, rank protection, owner protection');
    const adr = fs.readFileSync(path.join(ROOT, 'docs/adr/ADR-022-moderation-console.md'), 'utf8');
    ok(/manifests\/policy\/staff-roles\.json/.test(adr), 'ADR-022 points at the staff map');
}

// MediaHub's status check is a distinct Live capability, not a general Live read.
{
    const id = 'live.episodes.status.read';
    const cap = capabilities.get(id);
    ok(cap && cap.owner === 'live' && cap.visibility === 'internal' && cap.inputSchema === 'common.no-body@1'
        && cap.outputSchema === 'live.rundown-episode-status-result@1' && cap.implementedBy.length === 1
        && cap.implementedBy[0] === 'GET /internal/rundown/episodes/:streamId/status', 'Rundown status has exactly one internal reason-only endpoint');
    ok(services.get('live').capabilities.includes(id) && capabilities.check({ cap: [id] }, id).allowed
        && !capabilities.check({ cap: ['live.stream.read', 'live.lineage.resolve'] }, id).allowed, 'a generic Live read cannot claim the Rundown status capability');
}

// ── Capability catalog gaps (v0.34.0, roadmap §30.2) ──────────────────────
// Public reads that production serves to anyone are active; an action whose routes exist but are
// guarded by an older id today is planned as its own grant, names those routes, and says which id
// guards them; the package-only Publishing registers no capabilities.
{
    const gaps = {
        'live.channel.read': 'active', 'live.stream.read': 'active', 'live.discovery.read': 'active', 'live.owner.resolve': 'planned',
        'media.upload.create': 'planned', 'media.derivative.create': 'planned', 'media.derivative.read': 'planned', 'media.lifecycle.read': 'planned', 'media.lifecycle.transition': 'planned',
        'community.vote.set': 'planned', 'community.pulse.read': 'active', 'community.space.read': 'active', 'community.thread.read': 'active',
        'search.query.run': 'active',
    };
    for (const [id, status] of Object.entries(gaps)) {
        const c = capabilities.get(id);
        ok(c && c.status === status && id.startsWith(`${c.owner}.`), `${id} is ${status} and owned by its prefix`);
        if (status === 'planned') ok(c.description.startsWith('PLANNED'), `${id}: a planned capability says so first`);
        if (status === 'active') ok(c.visibility === 'public' && c.implementedBy.every(r => r.startsWith('GET ')), `${id}: an active §30.2 read is a public GET`);
    }
    ok(capabilities.get('community.post.create').status === 'active' && capabilities.get('community.post.create').implementedBy.includes('POST /api/v1/spaces/:space/threads'), 'Community serves the forum writes again');
    ok(capabilities.get('community.space.manage').status === 'active' && capabilities.get('community.space.manage').implementedBy.includes('PUT /api/v1/spaces/:space/members-only'), 'community.space.manage is served again, and names the one route it has');
    for (const id of ['community.space.read', 'community.space.manage', 'community.thread.read', 'community.post.create']) ok(capabilities.get(id).status === 'active' && services.get('community').capabilities.includes(id), `${id} is served by Community again`);
    for (const id of ['space.forum.read', 'space.forum.manage', 'space.thread.read', 'space.post.write', 'space.thread.write', 'space.pulse.read']) ok(capabilities.get(id).status === 'retired' && !services.get('space').capabilities.includes(id), `${id} retired from Space`);
    for (const id of ['media.upload.create', 'media.derivative.create']) ok(/media\.object\.upload/.test(capabilities.get(id).description) && capabilities.get(id).implementedBy.length > 0, `${id} names its routes and the id that guards them today`);
    ok(/media\.object\.read/.test(capabilities.get('media.lifecycle.read').description), 'media.lifecycle.read says media.object.read guards its routes today');
    ok(/community\.post\.create/i.test(capabilities.get('community.vote.set').description) && /community\.comment\.write/i.test(capabilities.get('community.vote.set').description) && capabilities.get('community.vote.set').implementedBy.length === 3, 'community.vote.set names the thread and comment vote routes and the grants that cover them today');
    ok(capabilities.get('live.owner.resolve').implementedBy.length === 0 && capabilities.get('live.owner.resolve').outputSchema === 'lineage.resolution@1', 'live.owner.resolve has no public route yet and answers lineage.resolution@1');
    ok(JSON.stringify(capabilities.get('search.query.run').implementedBy) === JSON.stringify(capabilities.get('search.query.delegate').implementedBy), 'search.query.run and search.query.delegate are the same routes, asked anonymously or for a person');
    const pub = services.get('publishing');
    ok(pub && pub.capabilities.length === 0 && pub.domains.length === 0 && !pub.health && /not registered as capabilities/.test(pub.notes), 'publishing is a library manifest with no capabilities (ADR-019)');
    ok(!capabilities.manifests.some(c => c.id.startsWith('publishing.')), 'no publishing.* capability: the product capabilities cover those routes');
}

// ── Retired services (v0.34.0) ───────────────────────────────────────────
// ── Media namespace grants (WS-G task 2) ──────────────────────────────────
// Five verbs per namespace: read, list, write (upload), delete and transform. list and delete are
// their own public, active, namespace-scoped capabilities; a family grant covers them; a developer
// app token's app.<project_id>.* covers both of the project's tenants' namespaces and nothing else.
{
    for (const [id, out] of [['media.object.list', 'media.object-list@1'], ['media.object.delete', 'media.object@1']]) {
        const c = capabilities.get(id);
        ok(c && c.owner === 'media' && c.status === 'active' && c.visibility === 'public' && c.resourceConstraints.includes('namespace') && c.outputSchema === out && c.inputSchema === 'common.no-body@1', `${id} is a public, active, namespace-scoped capability answering ${out}`);
    }
    ok(capabilities.get('media.object.delete').events.includes('media.object.deleted'), 'media.object.delete announces media.object.deleted');
    ok(capabilities.check({ cap: ['media.object.*'], ns: ['community'] }, 'media.object.delete', { namespace: 'community' }).allowed, 'the media.object.* family grants delete');
    ok(capabilities.check({ cap: ['media.object.list'], ns: ['community.*'] }, 'media.object.list', { namespace: 'community.avatars' }).allowed, 'a child namespace under a wildcard');
    ok(capabilities.check({ cap: ['media.object.list'], ns: ['community'] }, 'media.object.list', { namespace: 'community.avatars' }).code === 'capability.namespace_denied', 'the root alone is not its children');
    const app = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/identity.service-token-claims/valid/app-project-namespaces.json'), 'utf8'));
    const P = app.project_id;
    ok(app.ns.includes(P) && app.ns.includes(`app.${P}.*`), 'an app token names its project and app.<project_id>.*');
    ok(['', '.sandbox', '.avatars', '.sandbox.avatars'].every((x) => capabilities.namespaceAllowed(app.ns, `app.${P}${x}`)) && !capabilities.namespaceAllowed(app.ns, 'app.prj_01J00000000000000000000000.avatars'), 'app.<project_id>.* covers the project\'s namespaces only');
    ok(capabilities.get('media.derivative.create').status === 'planned' && /transform verb/.test(capabilities.get('media.derivative.create').description), 'media.derivative.create says Media accepts it as the transform verb');
}

// A retired manifest offers nothing: no domain, capability, event or namespace. OpenVibe.Realtime was
// closed by ADR-005 and never built, so it has no manifest at all: the estate describes no such service.
{
    for (const m of services.manifests.filter(s => s.status === 'retired')) {
        ok(['domains', 'capabilities', 'eventsProduced', 'eventsConsumed', 'namespacesOwned'].every(k => m[k].length === 0) && !m.publicOrigin && !m.health && !m.ready, `retired ${m.id} offers nothing`);
    }
    ok(services.get('realtime') === undefined, 'no realtime manifest: ADR-005 closed the service before it was built');
    const catalogJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/catalog.json'), 'utf8'));
    ok(!catalogJson.contracts.some(c => c.owner === 'realtime'), 'no contract names realtime as its owner');
}

// ── Ids ──────────────────────────────────────────────────────────────────
for (const kind of ['user', 'guest', 'app', 'mod']) {
    const id = ids.newId(kind);
    ok(contracts.validate('identity.subject-ref', { type: kind, id }).valid, `newId(${kind}) is a valid subject id`);
    ok(ids.formatSubject(ids.parseSubject(`${kind}:${id}`)) === `${kind}:${id}`, `${kind} round-trips`);
}
ok(ids.newId('user', 1000) < ids.newId('user', 2000), 'ulids sort by time');
ok(ids.parseSubject('user:42') === null && ids.parseSubject('user') === null && ids.parseSubject('svc:live') === null, 'malformed subjects are rejected');
ok(ids.principalSub({ type: 'service', id: 'live' }) === 'svc:live', 'service principal sub');
const nodeId = ids.newId('link');
ok(nodeId.startsWith('lnk_') && ids.principalSub({ type: 'link', id: nodeId }) === `link:${nodeId}`, 'node principal sub is link:lnk_<ULID>');
assert.throws(() => ids.principalSub({ type: 'link', id: 'lnk_42' }), /principals/);
ok(!ids.SUBJECT_TYPES.includes('node') && ids.parseSubject(`link:${nodeId}`) === null, 'a node is a principal, never a subject');
assert.throws(() => ids.principalSub({ type: 'user', id: ids.newId('user') }), /principals/);
for (const [kind, prefix] of [['watch', 'wch'], ['observation', 'wco'], ['check', 'ckr'], ['job', 'job'], ['task', 'tsk']]) ok(ids.newId(kind).startsWith(`${prefix}_`), `newId(${kind}) is ${prefix}_<ULID>`);
ok(contracts.validate('media.media-ref', { media_id: ids.legacyMediaId('live', 'vod', 42) }).valid, 'legacyMediaId is a valid MediaRef');
ok(contracts.validate('events.event-envelope', { event_id: ids.newId('event'), event_type: 'network.user.created', version: 1, source: 'network', actor: { type: 'system', id: 'network' }, timestamp: new Date().toISOString(), subject: { type: 'user', id: ids.newId('user') }, payload: {} }).valid, 'newId(event) builds a valid envelope');

// ── Envelope helpers ─────────────────────────────────────────────────────
const tp = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
ok(http.parseTraceparent(tp).traceId === '4bf92f3577b34da6a3ce929d0e0e4736', 'traceparent parsed');
ok(http.parseTraceparent('00-00000000000000000000000000000000-00f067aa0ba902b7-01') === null, 'all-zero trace id rejected');
const ctx = http.requestContext({ traceparent: tp, 'x-openvibe-request-id': 'req_abcdefgh', 'idempotency-key': 'k1' });
ok(ctx.traceId === '4bf92f3577b34da6a3ce929d0e0e4736' && ctx.requestId === 'req_abcdefgh' && ctx.idempotencyKey === 'k1', 'context continues the caller trace');
ok(http.parseTraceparent(ctx.traceparent).traceId === ctx.traceId, 'context traceparent is well-formed');
ok(http.requestContext({ 'x-openvibe-request-id': 'bad id!' }).requestId.startsWith('req_'), 'unsafe request id replaced');
ok(http.parseTraceparent(http.outboundHeaders(ctx).traceparent).traceId === ctx.traceId, 'outbound headers keep the trace');
const body = http.problem(403, 'capability.denied', { detail: 'media.object.upload not granted', ctx });
ok(contracts.validate('errors.problem@1', body).valid && body.error === body.detail, 'problem() output is a valid Problem with the legacy error field');
const res = { headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b; } };
http.sendProblem(res, 404, 'subject.not_found');
ok(res.statusCode === 404 && res.headers['content-type'] === 'application/problem+json' && JSON.parse(res.body).code === 'subject.not_found', 'sendProblem writes problem+json');
const req = { headers: {} };
http.middleware()(req, res, () => {});
ok(req.ov && res.headers['x-openvibe-request-id'] === req.ov.requestId, 'middleware attaches and echoes the context');

// ── Capability checks (denial cases first) ───────────────────────────────
const live = { sub: 'svc:live', cap: ['media.object.upload', 'media.object.read'], ns: ['live.*'] };
ok(capabilities.check(live, 'media.object.upload', { namespace: 'live.files' }).allowed, 'granted capability in granted namespace');
ok(capabilities.check(live, 'media.object.upload', { namespace: 'games.maps' }).code === 'capability.namespace_denied', 'other namespace denied');
ok(capabilities.check(live, 'network.coins.credit').code === 'capability.denied', 'ungranted capability denied');
ok(capabilities.check({ cap: [] }, 'chat.message.send').code === 'capability.denied', 'empty grant denied');
ok(capabilities.check(null, 'chat.message.send').code === 'capability.denied', 'no claims denied');
ok(capabilities.check(live, 'media.bucket.delete').code === 'capability.unknown', 'unknown capability denied');
ok(capabilities.check({ cap: ['media.object.*'], ns: ['live'] }, 'media.object.read', { namespace: 'live' }).allowed, 'family grant + exact namespace');
ok(!capabilities.check({ cap: ['media.*'], ns: ['*'] }, 'network.coins.debit').allowed, 'a family grant never crosses owners');
ok(!capabilities.grants(['media.object'], 'media.object.read'), 'a prefix without .* is not a family grant');
ok(!capabilities.namespaceAllowed(['live.*'], 'livestream'), 'namespace wildcard does not match a longer sibling name');

// ── Service tokens: issue, verify, guard, client ─────────────────────────
(async () => {
const { serviceAuth } = contracts;
const kp = require('crypto').generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = require('crypto').generateKeyPairSync('rsa', { modulusLength: 2048 });
const t0 = Math.floor(Date.now() / 1000);
const claims = { iss: 'https://openvibe.network', sub: 'svc:live', actor_type: 'service', aud: ['openvibe.network'], cap: ['network.coins.credit'], ns: ['live'], iat: t0, exp: t0 + 300, jti: 'jti_0123456789' };
const tok = serviceAuth.signServiceToken(claims, kp.privateKey);
const V = (t, o = {}) => serviceAuth.verifyServiceToken(t, { publicKey: kp.publicKey, issuer: 'https://openvibe.network', audience: 'openvibe.network', ...o });
ok(V(tok).ok && V(tok).claims.sub === 'svc:live', 'valid token verifies');
ok(V(serviceAuth.signServiceToken(claims, other.privateKey)).code === 'token.bad_signature', 'foreign key rejected');
ok(V(serviceAuth.signServiceToken({ ...claims, exp: t0 - 120 }, kp.privateKey)).code === 'token.expired', 'expired rejected');
ok(V(tok, { audience: 'openvibe.media' }).code === 'token.wrong_audience', 'wrong audience rejected');
ok(V(tok, { issuer: 'https://evil.example' }).code === 'token.wrong_issuer', 'wrong issuer rejected');
ok(V(serviceAuth.signServiceToken({ ...claims, sub: 'user:42' }, kp.privateKey)).code === 'token.invalid_claims', 'claims must match the contract');
const [h, p] = tok.split('.');
const none = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${p}.`;
ok(V(none).code === 'token.malformed', 'alg none rejected');
ok(V(`${h}.${Buffer.from(JSON.stringify({ ...claims, cap: ['network.coins.debit'] })).toString('base64url')}.${tok.split('.')[2]}`).code === 'token.bad_signature', 'tampered claims rejected');
ok(V('nope').code === 'token.malformed', 'garbage rejected');
// Developer apps (ADR-014): sandbox tokens are refused unless the receiver opts in.
const appClaims = { ...claims, sub: 'app:app_01J0000000000000000000000Z', actor_type: 'app', project_id: 'prj_01J0000000000000000000000Z', env: 'sandbox' };
const sandboxTok = serviceAuth.signServiceToken(appClaims, kp.privateKey);
ok(V(sandboxTok).code === 'token.sandbox_refused', 'sandbox app token refused by default');
ok(V(sandboxTok, { acceptSandbox: true }).ok, 'sandbox app token accepted when the receiver opts in');
ok(V(serviceAuth.signServiceToken({ ...appClaims, env: 'production' }, kp.privateKey)).ok, 'production app token accepted');
ok(V(serviceAuth.signServiceToken((({ project_id, ...rest }) => rest)(appClaims), kp.privateKey)).code === 'token.invalid_claims', 'an app token needs project_id');
ok(contracts.ids.newId('project').startsWith('prj_'), 'project ids use the prj prefix');
const nodeClaims = { ...claims, sub: 'link:lnk_01J0000000000000000000000Z', actor_type: 'link' };
ok(V(serviceAuth.signServiceToken(nodeClaims, kp.privateKey)).ok, 'node token accepted');
ok(V(serviceAuth.signServiceToken({ ...nodeClaims, sub: 'link:lnk_42' }, kp.privateKey)).code === 'token.invalid_claims', 'a malformed node id is rejected');
const agentId = contracts.ids.newId('agent');
const agentClaims = { ...claims, sub: contracts.ids.principalSub({ type: 'agent', id: agentId }), actor_type: 'agent', cap: ['chat.presence.read'], cap_confirm: ['chat.message.send'], project_id: 'prj_01J0000000000000000000000Z', env: 'production', on_behalf_of: 'usr_01J0000000000000000000000Z', act: { sub: 'svc:actor' } };
const agentTok = V(serviceAuth.signServiceToken(agentClaims, kp.privateKey));
ok(agentTok.ok, 'agent token accepted');
ok(!contracts.capabilities.check(agentTok.claims, 'chat.message.send').allowed, 'a cap_confirm capability is not granted by the token alone');
ok(V(serviceAuth.signServiceToken((({ on_behalf_of, ...rest }) => rest)(agentClaims), kp.privateKey)).code === 'token.invalid_claims', 'an agent token needs on_behalf_of');
ok(V(serviceAuth.signServiceToken({ ...agentClaims, actor_type: 'service' }, kp.privateKey)).code === 'token.invalid_claims', 'an agent sub needs actor_type agent');
ok(V(serviceAuth.signServiceToken({ ...agentClaims, sub: 'agent:agt_42' }, kp.privateKey)).code === 'token.invalid_claims', 'a malformed agent id is rejected');

const run = (guard, headers) => new Promise((resolve) => {
    const req = { headers, body: {} };
    const res = { headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { resolve({ status: this.statusCode, body: JSON.parse(b), req }); } };
    guard(req, res, () => resolve({ status: 200, req }));
});
const audit = [];
const opts = { publicKey: kp.publicKey, issuer: 'https://openvibe.network', audience: 'openvibe.network', onDecision: (d) => audit.push(d) };
let r = await run(serviceAuth.requireCapability('network.coins.credit', opts), { authorization: `Bearer ${tok}` });
ok(r.status === 200 && r.req.principal.sub === 'svc:live', 'granted capability passes with the principal attached');
r = await run(serviceAuth.requireCapability('network.coins.debit', opts), { authorization: `Bearer ${tok}` });
ok(r.status === 403 && r.body.code === 'capability.denied' && contracts.validate('errors.problem', r.body).valid, 'ungranted capability is a 403 problem');
r = await run(serviceAuth.requireCapability('network.coins.credit', opts), { authorization: 'Bearer garbage', 'x-internal-key': 'k' });
ok(r.status === 401 && r.body.code === 'token.malformed', 'a bad token is not rescued by an old X-Internal-Key');
r = await run(serviceAuth.requireCapability('network.coins.credit', opts), { 'x-internal-key': 'k' });
ok(r.status === 403 && r.body.code === 'capability.denied', 'an X-Internal-Key alone opens nothing (retired, plan T2)');
r = await run(serviceAuth.requireCapability('network.coins.credit', opts), {});
ok(r.status === 403, 'no credentials, no access');
r = await run(serviceAuth.requireCapability('media.object.upload', { ...opts, audience: 'openvibe.network', namespace: () => 'games.maps' }), { authorization: `Bearer ${serviceAuth.signServiceToken({ ...claims, cap: ['media.object.*'], ns: ['live.*'] }, kp.privateKey)}` });
ok(r.status === 403 && r.body.code === 'capability.namespace_denied', 'namespace constraint enforced');
ok(audit.length === 6 && audit.filter(a => a.allowed).length === 1, 'every decision reaches the audit hook');
assert.throws(() => serviceAuth.requireCapability('nope.nope.nope'), /unknown capability/);

let calls = 0;
const fakeFetch = async (url, init) => { calls++; const b = new URLSearchParams(init.body); ok(b.get('grant_type') === 'client_credentials' && b.get('audience') === 'openvibe.network', 'client sends client_credentials'); return { ok: true, status: 200, json: async () => ({ access_token: `t${calls}`, expires_in: 300 }) }; };
const client = serviceAuth.createTokenClient({ tokenUrl: 'http://x/oauth/token', clientId: 'live', clientSecret: 's', audience: 'openvibe.network', fetchImpl: fakeFetch });
const [a1, a2] = await Promise.all([client.getToken(), client.getToken()]);
ok(a1 === 't1' && a2 === 't1' && calls === 1, 'concurrent callers share one fetch');
ok((await client.authHeaders()).Authorization === 'Bearer t1' && calls === 1, 'cached until near expiry');
client.invalidate(); await client.getToken(); ok(calls === 2, 'invalidate forces a refetch');
const failing = serviceAuth.createTokenClient({ tokenUrl: 'x', clientId: 'live', clientSecret: 'bad', audience: 'a', fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ error: 'invalid_client' }) }) });
await assert.rejects(failing.getToken(), /401: invalid_client/);

// ── Manifest-derived registry (WS-C task 1): addresses, exposure, sites ──
{
    const ms = services.manifests;
    const ports = new Map();
    for (const m of ms) {
        ok(m.exposure && typeof m.exposure.state === 'string', `${m.id} says where it can be reached (exposure)`);
        const runs = ['live', 'internal'].includes(m.exposure.state) && !!m.ready;
        if (runs) ok(typeof m.internalOrigin === 'string', `${m.id} runs: it names its loopback address (internalOrigin)`);
        if (m.internalOrigin) {
            const port = new URL(m.internalOrigin).port;
            ok(!ports.has(port), `${m.id} internalOrigin port ${port} is its own${ports.has(port) ? ` (also ${ports.get(port)})` : ''}`);
            ports.set(port, m.id);
        }
        if (m.exposure.state === 'library') ok(m.exposure.package && m.exposure.repo, `${m.id} library names its package and repository`);
        if (m.exposure.state === 'live' && m.exposure.publicSite === 'service') ok(!!m.publicOrigin || (m.domains || []).length > 0 || !!m.exposure.note, `${m.id} is live: it has a public origin, its domains, or a note saying where`);
        if (m.site) ok(!!(m.publicOrigin || m.site.host), `${m.id} site has a host`);
    }
    const positions = ms.filter(m => m.site).map(m => m.site.position);
    ok(new Set(positions).size === positions.length, 'site positions are unique');
    ok(ms.filter(m => m.site).length >= 10, 'the network\'s sites are in the manifests');
}

// ── Lifecycle declarations (WS-P task 1): liveness, shutdown, recovery, rollback, contracts, leases ──
// Every manifest declares all six; a part that does not apply is { none: reason }. A service that runs
// (it has an internalOrigin) declares a real liveness endpoint (its `health`) and a real shutdown; one
// that runs nothing (library, repository, retired) declares none for both. contracts.range is the
// contractRanges entry, so the two cannot drift.
{
    const PARTS = ['liveness', 'shutdown', 'startupRecovery', 'rollback', 'contracts', 'leases'];
    const isNone = (v) => !!v && typeof v.none === 'string' && Object.keys(v).length === 1;
    for (const m of services.manifests) {
        const lc = m.lifecycle;
        ok(lc && PARTS.every(k => lc[k]), `${m.id} declares its lifecycle (${PARTS.join(', ')})`);
        const runs = typeof m.internalOrigin === 'string';
        if (runs) {
            ok(!isNone(lc.liveness) && lc.liveness.endpoint === m.health, `${m.id} liveness endpoint is its health path (${m.health})`);
            ok(!isNone(lc.shutdown) && typeof lc.shutdown.deadlineSeconds === 'number' && lc.shutdown.drains.length > 0, `${m.id} runs: it declares its shutdown signal, deadline and drains`);
            ok(!isNone(lc.startupRecovery) && !isNone(lc.rollback), `${m.id} runs: it declares what it resumes at boot and how it is rolled back`);
        }
        if (['library', 'repository', 'retired'].includes(m.exposure.state)) ok(isNone(lc.liveness) && isNone(lc.shutdown) && isNone(lc.startupRecovery), `${m.id} runs nothing: liveness, shutdown and recovery are none`);
        const range = m.contractRanges && m.contractRanges['openvibe-contracts'];
        if (range) ok(lc.contracts.range === range, `${m.id} lifecycle.contracts.range is its contractRanges entry (${range})`);
        else ok(isNone(lc.contracts), `${m.id} has no contractRanges entry, so its lifecycle.contracts is none`);
        if (!isNone(lc.shutdown) && lc.shutdown.workers) ok(lc.shutdown.workers.deadlineSeconds >= lc.shutdown.deadlineSeconds, `${m.id} workers drain at least as long as the main process`);
        if (!isNone(lc.leases)) for (const c of lc.leases.claims) ok(c.fencing.length >= 10, `${m.id} says how a stale holder of "${c.what}" is fenced`);
    }
    // Each lifecycle field carries a short description (walked through oneOf branches).
    const described = [];
    (function walk(node, at) {
        if (!node || typeof node !== 'object') return;
        for (const [k, v] of Object.entries(node.properties || {})) {
            described.push([`${at}.${k}`, typeof v.description === 'string' && v.description.length > 0]);
            walk(v, `${at}.${k}`);
            for (const b of v.oneOf || []) walk(b, `${at}.${k}`);
            if (v.items) walk(v.items, `${at}.${k}[]`);
        }
    })(contracts.schema('registry.service-manifest').properties.lifecycle, 'lifecycle');
    ok(described.length >= 25, `lifecycle schema fields walked (${described.length})`);
    for (const [at, has] of described) ok(has, `${at} has a description`);
    const V = (lifecycle) => contracts.validate('registry.service-manifest@1', { ...services.get('media'), lifecycle }).valid;
    const media = services.get('media').lifecycle;
    ok(V(media), 'the media lifecycle validates on its own manifest');
    ok(!V({ ...media, shutdown: { ...media.shutdown, deadlineSeconds: -1 } }), 'a negative deadline fails');
    ok(!V({ ...media, shutdown: { ...media.shutdown, signal: 'SIGKILL' } }), 'SIGKILL is not a stop signal a process can handle');
    ok(!V({ ...media, rollback: { ...media.rollback, blockers: [] } }), 'blockers is a non-empty list or { none }');
    ok(!V({ ...media, contracts: { range: 'latest' } }), 'contracts.range is a version range');
    ok(!V({ ...media, liveness: { none: 'x', endpoint: '/healthz' } }), 'none stands alone');
}

// ── User-module namespaces ────────────────────────────────────────────────
{
    const { modules } = contracts;
    ok(modules.namespaces.length >= 6, 'seed namespaces present');
    for (const n of modules.namespaces) {
        ok(contracts.validate('modules.namespace@1', n).valid, `namespace ${n.namespace} matches the contract`);
        ok(serviceIds.has(n.owner), `${n.namespace} owner ${n.owner} is a service`);
        for (const f of n.publicFields) ok(n.schema.properties && n.schema.properties[f], `${n.namespace} public field ${f} is in its schema`);
        ok(n.onOwnerRemoved !== 'delete-after-retention' || Number.isInteger(n.retentionDays), `${n.namespace} deletion has a retention period`);
    }
    for (const n of modules.namespaces) {
        for (const [svc, fields] of Object.entries(n.readers || {})) {
            ok(serviceIds.has(svc) && svc !== n.owner, `${n.namespace} reader ${svc} is another service`);
            for (const f of fields) ok(n.schema.properties[f], `${n.namespace} field ${f} readable by ${svc} is in its schema`);
        }
        // Every earlier version has a migration path, and each step's result is valid at the next version.
        for (let v = 1; v < n.version; v++) ok(modules.upgrade(n.namespace, {}, v) && modules.upgrade(n.namespace, {}, v).version === n.version, `${n.namespace} v${v} upgrades to v${n.version}`);
        ok(n.version === 1 || typeof n.migration === 'string', `${n.namespace} v${n.version} says how older records upgrade`);
    }
    ok(modules.validateData('chat.tts_defaults', { send: true, volume: 40, sources: { kick: false } }).valid, 'valid module data passes');
    ok(!modules.validateData('chat.tts_defaults', { volume: 101 }).valid, 'out-of-range value fails');
    ok(!modules.validateData('chat.tts_defaults', { send: true, password: 'x' }).valid, 'unknown field fails');
    const up = modules.upgrade('chat.tts_defaults', { voice: 'a', rate: 1, muted: true }, 1);
    ok(up.version === 2 && up.upgraded && JSON.stringify(up.data) === '{}' && modules.validateData('chat.tts_defaults', up.data).valid, 'a v1 tts record upgrades to a valid v2 record');
    ok(modules.upgrade('tools.usage', { recent: [{ tool: 'img' }] }, 1).data.recent.length === 1 && !modules.upgrade('tools.usage', {}, 2).upgraded, 'tools.usage v1 → v2 keeps recent; current records are left alone');
    ok(modules.upgrade('live.profile', {}, 1).upgraded === false, 'a current-version record is not upgraded');
    ok(JSON.stringify(modules.serviceView('ai.preferences', 'ai', { style: 'casual', history: false })) === '{"style":"casual","history":false}', 'a listed reader sees its fields');
    ok(JSON.stringify(modules.serviceView('live.stats', 'ai', { streams_30d: 2, new_followers_30d: 5 })) === '{"streams_30d":2}', 'an unlisted service sees public fields only');
    ok(modules.serviceView('live.stats', 'live', { new_followers_30d: 5 }).new_followers_30d === 5, 'the owner sees everything');
    ok(modules.validateData('tools.usage', { favorites: ['img', 'yt'] }).valid && !modules.validateData('tools.usage', { favorites: ['img', 'img'] }).valid, 'favorites are unique tool ids');
    ok(!modules.validateData('tools.usage', { recent: Array.from({ length: 30 }, () => ({ tool: 'x'.repeat(80), at: 'y'.repeat(300) })) }).valid, 'over quota fails');
    ok(!modules.validateData('nope.nope', {}).valid && !modules.validateData('chat.preferences', []).valid, 'unknown namespace / non-object fails');
    ok(JSON.stringify(modules.publicView('live.profile', { followers: 3, stream_minutes_30d: 99 })) === '{"followers":3}', 'public view keeps only public fields');
    ok(modules.canWrite('chat.preferences', { type: 'user' }) && !modules.canWrite('live.profile', { type: 'user' }), 'user write follows writers');
    ok(modules.canWrite('live.profile', { type: 'service', id: 'live' }) && !modules.canWrite('live.profile', { type: 'service', id: 'tools' }), 'only the owning service writes');

    // live.layout: where a person put each picture-in-picture, kept in their account (Live's /api/me/layout).
    const place = { x: 0.72, y: 0.7, w: 0.25, mode: 'dock', tuck: null, muted: true, at: 1760000000000 };
    const layout = (pip) => ({ pip });
    ok(modules.validateData('live.layout', layout({ '12:34': place })).valid, 'live.layout takes a place per slot and source');
    ok(modules.validateData('live.layout', layout({ '12:34': { ...place, mode: 'float', tuck: 'left' } })).valid, 'a floating, tucked place is valid');
    ok(!modules.validateData('live.layout', layout({ 'slot:source': place })).valid, 'a place key that is not <slot>:<source> is refused');
    ok(!modules.validateData('live.layout', layout({ '12:34': { ...place, x: 1.2 } })).valid, 'a place outside the frame is refused');
    ok(!modules.validateData('live.layout', layout({ '12:34': { ...place, extra: 1 } })).valid, 'an unknown field is refused');
    ok(!modules.validateData('live.layout', layout(Object.fromEntries(Array.from({ length: 61 }, (_, i) => [`1:${i}`, place])))).valid, 'more than 60 places is refused');
}

// ── openvibe-contracts-check (the CLI services run in CI) ─────────────────
{
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ovc-check-'));
    const bin = path.join(ROOT, 'bin/check-service.js');
    const check = (files, service = 'network') => {
        fs.rmSync(path.join(tmp, 'src'), { recursive: true, force: true });
        fs.mkdirSync(path.join(tmp, 'src'), { recursive: true });
        for (const [n, body] of Object.entries(files)) fs.writeFileSync(path.join(tmp, 'src', n), body);
        try { return { code: 0, out: execFileSync(process.execPath, [bin, '--service', service, '--src', 'src'], { cwd: tmp, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }) }; }
        catch (e) { return { code: e.status, out: String(e.stdout) + String(e.stderr) }; }
    };
    let c = check({ 'a.js': "router.post('/x', guard('network.coins.credit'), h); validate('identity.subject-ref@1', v);" });
    ok(c.code === 0 && /1 capabilities enforced \[network.coins.credit\]/.test(c.out), 'owned capability passes: ' + c.out);
    c = check({ 'a.js': "router.post('/', tenantAuth({ capability: 'media.object.upload' }), h)" }, 'media');
    ok(c.code === 0 && /\[media.object.upload\]/.test(c.out), 'route-option capabilities are checked too');
    c = check({ 'a.js': "requireCapability('network.coins.mint')" });
    ok(c.code === 1 && /not defined/.test(c.out), 'unknown capability fails');
    c = check({ 'a.js': "requireCapability('media.object.upload')" });
    ok(c.code === 1 && /owned by media, not network/.test(c.out), 'another service\'s capability fails');
    c = check({ 'a.js': "assertValid('identity.subject-ref@9', v)" });
    ok(c.code === 1 && /not @9/.test(c.out), 'unknown contract major fails');
    c = check({ 'a.js': '' }, 'nope');
    ok(c.code === 1 && /no service manifest/.test(c.out), 'unknown service fails');
    fs.rmSync(tmp, { recursive: true, force: true });
}

// ── Config snapshots (WS-C task 7): what the schema cannot say across fields ──
// classification names exactly the keys of values; a secret-class value is always a keyed
// fingerprint marker and nothing else is one; the checksum is the sha256 of the values as shown.
{
    const crypto = require('crypto');
    const canon = (v) => (Array.isArray(v) ? `[${v.map(canon).join(',')}]` : v && typeof v === 'object' ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}` : JSON.stringify(v));
    const sha = (v) => crypto.createHash('sha256').update(canon(v)).digest('hex');
    const s = contracts.schema('common.config-snapshot');
    ok(JSON.stringify(s.properties.state.enum) === JSON.stringify(['proposed', 'active', 'superseded', 'rejected', 'rolled_back']), 'config-snapshot states');
    ok(!JSON.stringify(s).includes('"sha256"'), 'config-snapshot: a secret is never an unkeyed sha256');
    const dir = path.join(ROOT, 'fixtures/common.config-snapshot/valid');
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.json'))) {
        const snap = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        ok(JSON.stringify(Object.keys(snap.values).sort()) === JSON.stringify(Object.keys(snap.classification).sort()), `config-snapshot ${f}: every key classified`);
        for (const [k, v] of Object.entries(snap.values)) {
            const marker = !!(v && typeof v === 'object' && v.redacted === true);
            ok(marker === (snap.classification[k] === 'secret'), `config-snapshot ${f}: ${k} is redacted exactly when it is secret`);
            if (marker) ok(JSON.stringify(Object.keys(v).sort()) === '["fingerprint","redacted"]', `config-snapshot ${f}: ${k} is a fingerprint, never an unkeyed hash`);
        }
        ok(snap.checksum === sha(snap.values), `config-snapshot ${f}: checksum is sha256 of the values as shown`);
    }
}

// ── Moderation audit events (ADR-022, WS-D task 1): one shared payload, one event per producer ──
// Events requires an event's prefix to be its source, so each service has its own type; the ones
// without an older shape are common.moderation-action@1, and Network consumes every one of them.
{
    const moderation = contracts.catalog.filter(c => /\.moderation\.action$/.test(c.id));
    for (const svc of ['media', 'tools', 'games', 'wiki', 'blog', 'news', 'reviews', 'deals', 'coupons', 'trade', 'services']) {
        const id = `${svc}.moderation.action`;
        const c = moderation.find(x => x.id === id);
        ok(c && c.owner === svc && c.adr === 'ADR-022', `${id} is owned by ${svc}`);
        ok(contracts.schema(id).$ref === '../../common/moderation-action.v1.json', `${id} is a common.moderation-action@1`);
    }
    // A retired type (codes.moderation.action, 0.113.0) stays loadable for history; nothing produces it any more.
    for (const c of moderation.filter(x => x.status !== 'retired')) ok(services.get('network').eventsConsumed.includes(c.id), `network consumes ${c.id} into the moderation audit log`);
    const M = (v) => contracts.validate('common.moderation-action@1', v).valid;
    const base = { action: 'post.hidden', target: { type: 'post', id: 'p1', owner_subject: null }, actor_subject: null };
    ok(M(base) && M({ ...base, reason: 'spam', details: { previous: 'published' } }), 'action, target and actor_subject are enough; reason and details are optional');
    for (const k of ['action', 'target', 'actor_subject']) ok(!M({ ...base, [k]: undefined }), `a moderation action needs ${k}`);
    for (const action of ['Post.Hidden', 'post hidden', 'post.', '.hidden', 'x'.repeat(65)]) ok(!M({ ...base, action }), `"${action.slice(0, 12)}" is not a verb id`);
    ok(!M({ ...base, text: 'the post' }) && !M({ ...base, target: { ...base.target, title: 'Hi' } }), 'it never carries the content');
}

// ── Release notifications (WS-P task 9, ADR-016): host.release.published, public, identifiers only ──
// A network service's release went live (subject release, visibility public: browsers get it over
// Events realtime). Tenant hosting's activations are space.deploy.activated since the engine moved to OpenVibe.Space
// (0.149.0; host.deploy.activated is retired at 0.150.0): first-party, its own shape; neither payload passes for the other.
{
    const R = (p) => contracts.validate('host.release.published@1', p).valid;
    const D = (p) => contracts.validate('space.deploy.activated@1', p).valid;
    const cat = (id) => contracts.catalog.find(c => c.id === id);
    ok(cat('host.release.published') && cat('host.release.published').owner === 'host' && cat('host.release.published').visibility === 'public', 'host.release.published is a public Host event');
    ok(cat('space.deploy.activated') && cat('space.deploy.activated').visibility === 'first-party', 'space.deploy.activated is first-party (tenant hosting)');
    ok(cat('host.deploy.activated') && cat('host.deploy.activated').status === 'retired', 'host.deploy.activated is retired (the engine moved to Space)');
    ok(services.get('host').eventsProduced.includes('host.release.published'), 'the host manifest produces host.release.published');
    ok(!services.get('host').eventsProduced.includes('host.deploy.activated'), 'the host manifest no longer produces host.deploy.activated');
    ok(services.get('space').eventsProduced.includes('space.deploy.activated'), 'the space manifest produces space.deploy.activated');
    const rel = { service: 'live', release: 'd4e849f2', commit: null, origin: 'https://openvibe.live', deployed_at: '2026-09-26T08:00:05.000Z' };
    const ten = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/space.deploy.activated/valid/tenant-site.json'), 'utf8'));
    ok(R(rel) && D(ten) && !R(ten) && !D(rel) && !R({ ...rel, ...ten }), 'a release and a tenant activation are two contracts that never mix');
    ok(!contracts.schema('space.deploy.activated').oneOf && !contracts.schema('host.release.published').oneOf, 'one shape each');
    for (const k of ['service', 'release', 'commit', 'origin', 'deployed_at']) ok(!R({ ...rel, [k]: undefined }), `a release needs ${k} (commit and origin may be null)`);
    for (const extra of [{ commits: [] }, { notes: 'x' }, { url: 'https://openvibe.live/updates' }]) ok(!R({ ...rel, ...extra }), `a release carries identifiers only (${Object.keys(extra)[0]})`);
    ok(R({ ...rel, release: 'd4e849f2a1b3c5d7e9f0a2b4c6d8e0f1a3b5c7d9' }) && !R({ ...rel, release: 'd4e84' }), 'a release is 7 to 40 hex, as registry.release-manifest@1 says');
    ok(contracts.schema('registry.release-manifest').properties.release.pattern === contracts.schema('host.release.published').properties.release.pattern, 'the release pattern is the release manifest\'s');
}

// ── A person's realtime topic (WS-E task 3, WS-F task 1; ADR-005 amendment 2) ──
// network.notification.created carries what a badge needs and nothing it shows; a realtime ticket can
// never pass for a session (issuer, typ, audience); the badge's topics are Events patterns, never user:<id>.
{
    const cat = (id) => contracts.catalog.find(c => c.id === id);
    for (const id of ['network.notification.created', 'identity.realtime-ticket-claims', 'network.realtime-ticket-result']) {
        ok(cat(id) && cat(id).owner === 'network' && cat(id).visibility === 'first-party' && cat(id).adr === 'ADR-005', `${id} is a first-party Network contract under ADR-005`);
    }
    ok(services.get('network').eventsProduced.includes('network.notification.created'), 'the network manifest produces network.notification.created');
    const N = (p) => contracts.validate('network.notification.created@1', p).valid;
    const n = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.notification.created/valid/stream-live.json'), 'utf8'));
    ok(N(n), 'a go-live notification event');
    for (const k of ['title', 'message', 'url', 'icon', 'sender_id', 'sender_name', 'sender_avatar', 'rich_content', 'user_id', 'subject']) ok(!N({ ...n, [k]: 'x' }), `the event never carries ${k}`);
    for (const k of ['notification_id', 'type', 'category', 'priority', 'created_at', 'unread_count']) ok(!N({ ...n, [k]: undefined }), `the event needs ${k}`);
    const T = (c) => contracts.validate('identity.realtime-ticket-claims@1', c).valid;
    const t = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/identity.realtime-ticket-claims/valid/badge-ticket.json'), 'utf8'));
    ok(T(t), 'a realtime ticket');
    ok(!T({ ...t, iss: 'https://openvibe.network' }) && !T({ ...t, typ: undefined }) && !T({ ...t, aud: ['openvibe.network'] }), 'a ticket never has a session\'s issuer, lacks typ, or names another audience');
    ok(!T({ ...t, subject_id: t.sub }) && !T({ ...t, id: 57 }) && !T({ ...t, cap: ['events.event.read'] }), 'a ticket carries no session or principal claims');
    const R = (r) => contracts.validate('network.realtime-ticket-result@1', r).valid;
    const r = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.realtime-ticket-result/valid/badge.json'), 'utf8'));
    ok(R(r) && !R({ ...r, topics: ['user:' + t.sub] }) && !R({ ...r, topics: ['network.notification:x'] }), 'the badge subscribes to Events patterns, never user:<id>');
    // The badge's pattern matches the event type (Events topics.js: `*` is one or more whole segments).
    const match = (p, type) => new RegExp(`^${p.split('.').map(s => (s === '*' ? '[a-z0-9_]+(?:\\.[a-z0-9_]+)*' : s)).join('\\.')}$`).test(type);
    ok(r.topics.every(p => match(p, 'network.notification.created')), 'the ticket\'s topics match network.notification.created');
    ok(R({ ...r, expires_in: 300 }) && !R({ ...r, expires_in: 301 }), 'a ticket lives at most 300 s');
}

// ── Project usage (WS-N task 4, ADR-014): one shared rollup payload, one event per producer ──
// Every <service>.usage.recorded is common.usage-recorded@1, owned by its service and consumed by
// Network (the project dashboard). A rollup counts, it never says who: no subject, app, address,
// input or message, and at most ten sampled failures.
{
    const usage = contracts.catalog.filter(c => /\.usage\.recorded$/.test(c.id));
    ok(usage.length >= 2 && ['tools', 'events'].every(svc => usage.some(c => c.id === `${svc}.usage.recorded`)), 'tools and events publish usage rollups');
    for (const c of usage) {
        ok(c.owner === c.id.split('.')[0] && c.adr === 'ADR-014', `${c.id} is owned by ${c.id.split('.')[0]}`);
        ok(contracts.schema(c.id).$ref === '../../common/usage-recorded.v1.json', `${c.id} is a common.usage-recorded@1`);
        ok(services.get('network').eventsConsumed.includes(c.id), `network consumes ${c.id} into project usage`);
    }
    const U = (v) => contracts.validate('common.usage-recorded@1', v).valid;
    const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/common.usage-recorded/valid/tools-jobs-hour.json'), 'utf8'));
    ok(U(base), 'an hour of jobs');
    for (const k of ['project_id', 'env', 'capability', 'unit', 'window', 'window_start', 'window_end', 'quantity', 'errors']) ok(!U({ ...base, [k]: undefined }), `a rollup needs ${k}`);
    for (const k of ['subject', 'owner', 'actor', 'user_id', 'app_id', 'ip', 'session', 'input', 'request_id']) ok(!U({ ...base, [k]: 'x' }), `a rollup never carries ${k}`);
    const props = Object.keys(contracts.schema('common.usage-recorded').properties);
    ok(!props.some(p => /subject|owner|actor|user|ip|session|address/.test(p)), 'no field of the rollup names who did it');
    const sample = base.samples[0];
    ok(!U({ ...base, samples: Array.from({ length: 11 }, () => sample) }), 'at most ten sampled failures: a rollup, not a request log');
    for (const ref of ['usr_01JAB2C3D4E5F6G7H8J9K0MNPQ', 'app_01JAB2C3D4E5F6G7H8J9K0MNPQ', 'req_01JAB2C3D4E5F6G7H8J9K0MNPQ']) ok(!U({ ...base, samples: [{ ...sample, ref }] }), `a sample never refers to ${ref.slice(0, 3)}_`);
    ok(!U({ ...base, window: 'minute' }) && U({ ...base, window: 'day' }), 'windows are an hour or a day');
    const R = (v) => contracts.validate('network.project-usage-result@1', v).valid;
    const res = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/network.project-usage-result/valid/dashboard.json'), 'utf8'));
    ok(R(res) && !R({ ...res, range: { ...res.range, days: 91 } }), 'a dashboard covers at most 90 days');
    ok(res.errors.recent.every(e => contracts.validate('common.usage-recorded@1', { ...base, samples: [{ at: e.at, code: e.code, ...(e.status ? { status: e.status } : {}), ...(e.trace_id ? { trace_id: e.trace_id } : {}), ...(e.ref ? { ref: e.ref } : {}) }] }).valid), 'the dashboard\'s recent failures are the rollups\' samples');
}

// ── Capability schemas (WS-C task 4): a ratchet over compatibility/capability-schema-gaps.json ──
sub(path.join(__dirname, 'ai-activity-capability.test.js'));
sub(path.join(__dirname, 'ai-actions-cancel-capability.test.js'));
sub(path.join(__dirname, 'capability-schemas.test.js'));
sub(path.join(__dirname, 'bench-model-optout.test.js'));
// The model asked for, the model that answered and the AI receipt on each side of a match (plan 275): bench.match@1 1.1.0.
sub(path.join(__dirname, 'bench-match-model-proof.test.js'));

// ── OpenAPI per service (WS-C task 6): generated/openapi valid, complete and up to date ──
sub(path.join(__dirname, 'openapi.test.js'));
// The Python client generated from the same documents (ADR-034 §4): an allowed call and a typed refusal, run.
sub(path.join(__dirname, 'python-client.test.js'));
// Loyalty is never money (ADR-012, WS-K task 9).
sub(path.join(__dirname, 'loyalty-policy.test.js'));
// Presence is ephemeral, in Chat's delivery plane; no Events topic (ADR-005 amendment 1).
sub(path.join(__dirname, 'presence-policy.test.js'));
// The public chat archive removal request: what a person sends to have a message, or a name, taken down.
sub(path.join(__dirname, 'chat-archive-removal-contracts.test.js'));
// OpenVibe.Bot's manifest matches the capabilities and events Bot declares (ADR-043).
sub(path.join(__dirname, 'bot-manifest.test.js'));
// Plan 129: an fs command sends one file to another of the owner's machines through Link Send.
sub(path.join(__dirname, 'bot-fs-send.test.js'));
// Every OpenVibe.Sites catalog domain has one home in Contracts (plan T11 lane D).
sub(path.join(__dirname, 'product-catalog.test.js'));
// The cross-site analytics query answer: aggregates only, a count under five hidden (plan-analytics-1219.md, module 7).
sub(path.join(__dirname, 'analytics-query-result-contracts.test.js'));
// The one activity feed entry Bot's robot activity and Chat's vibe-coding steps share (plan new 180).
sub(path.join(__dirname, 'activity-entry.test.js'));
// The timeline Signals answer: one bounded shape for Media and both SDK clients (plan new 324).
sub(path.join(__dirname, 'media-timeline-signals-contracts.test.js'));
// Named object zones: identity, retired names, list limits and per-zone usage (ADR-031 amendment 2026-10-02).
sub(path.join(__dirname, 'zones.test.js'));
// *.usage.recorded rollups are counts: only network, services and zone may consume one, never billing (T5 step 8).
sub(path.join(__dirname, 'usage-topics.test.js'));
sub(path.join(__dirname, 'report-ai-usage-effort.test.js'));
sub(path.join(__dirname, 'billing-grace.test.js'));
sub(path.join(__dirname, 'resources.test.js'));
// The wait record (plan A2): a wait is a record, not a running loop.
sub(path.join(__dirname, 'actor-wait.test.js'));
sub(path.join(__dirname, 'actor-ask.test.js'));
// actor.assignment@1's effective level (plan 246): a child is capped at its parent's level.
sub(path.join(__dirname, 'actor-assignment-level.test.js'));
sub(path.join(__dirname, 'batching-latency.test.js'));
sub(path.join(__dirname, 'agent-ui-event.test.js'));
// The agents' bus message: the envelope and what each type carries.
sub(path.join(__dirname, 'agent-bus-contracts.test.js'));
// The agent sheet's Access: routes under actor.agent.manage and display-only access in actor.agent-sheet@1.
sub(path.join(__dirname, 'actor-agent-sheet-access.test.js'));
// A Run job's earliest start (plan 377): starts_at on the create body and in the job's timings.
sub(path.join(__dirname, 'run-job-starts-at.test.js'));
// A Run job that waits for an approved event (plan 377): waits_for on the create body and in the read.
sub(path.join(__dirname, 'run-job-waits-for.test.js'));
// Read-aloud in a voice on the person's own Link machine: the planned speech value of bot.command@1's ai kind.
sub(path.join(__dirname, 'bot-command-ai-speech.test.js'));
// Input aimed at a desk's picture: bot.command@1's input seq and where it is allowed.
sub(path.join(__dirname, 'bot-command-input-seq.test.js'));
// The design-only workspace binding (plan 283): owned, expiring references and the idempotent reconcile rule.
sub(path.join(__dirname, 'run-workspace-binding.test.js'));
sub(path.join(__dirname, 'run-workspace-binding-views.test.js'));
// A desktop's hold and charge on Run's session record (plan 281): run.session@1 1.1.0 billing.
sub(path.join(__dirname, 'run-session-billing.test.js'));
sub(path.join(__dirname, 'network-consent.test.js'));
// The cross-site analytics query: metrics by dimensions over a time range (plan-analytics-1219.md, module 7).
sub(path.join(__dirname, 'analytics-query-contracts.test.js'));
// The machines hub (plan L34): one catalogue of roles, declared by the products that own them.
sub(path.join(__dirname, 'machines.test.js'));
// Labels and choices (L1): one label list, one choice list, and the AI's suggestion stored as suggested.
sub(path.join(__dirname, 'content-labels.test.js'));
// Documentation currency (roadmap WS-U task 3): a placeholder service with no repository yet is skipped, not a gap.
sub(path.join(__dirname, 'docs-currency.test.js'));
// The public chat archive request: the relay scope and the relay reference.
sub(path.join(__dirname, 'chat-archive-contracts.test.js'));
sub(path.join(__dirname, 'chat-archive-types.test.js'));
// The outside platforms are Twitch, Kick and YouTube; an unknown one is handled as before.
sub(path.join(__dirname, 'outside-platforms.test.js'));
sub(path.join(__dirname, 'test-runner-selection.test.js'));

// ── Estate (plan T1 step 3): docs/ESTATE.md and manifests/repositories are generated ──
// A checkout tree is read into one repository manifest and the document; --check fails on drift, and with
// no checkout root (CI) it still checks the document against the committed manifests.
{
    const os = require('os');
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ovc-estate-'));
    const root = path.join(tmp, 'estate');
    const out = path.join(tmp, 'out');
    const run = (...a) => spawnSync(process.execPath, [path.join(ROOT, 'scripts/estate.js'), ...a], { encoding: 'utf8' });
    const write = (rel, body) => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), body); };
    const pin = (v) => `https://codeload.github.com/OpenVibers/OpenVibe.Contracts/tar.gz/refs/tags/${v}`;
    write('OpenVibe.Live/package.json', JSON.stringify({ name: 'openvibe-live', version: '1.2.3', dependencies: { 'openvibe-contracts': pin('v0.9.1') }, engines: { node: '>=22' } }));
    write('OpenVibe.Live/STATUS.json', JSON.stringify({ repository: 'OpenVibers/OpenVibe.Live', stage: 'beta', deployed: true, runtime: 'node 22, better-sqlite3', domain: 'openvibe.live', wave: 'W1', updated: '2026-10-01' }));
    write('OpenVibe.Live/migrations/0001_initial.sql', 'CREATE TABLE t (id integer primary key);\n');
    let r = run(root, '--out', out);
    ok(r.status === 0, `estate generates from a checkout tree: ${r.stdout}${r.stderr}`);
    const record = JSON.parse(fs.readFileSync(path.join(out, 'manifests/repositories/OpenVibe.Live.json'), 'utf8'));
    ok(record.name === 'OpenVibe.Live' && record.service === 'live' && record.product === 'Live' && record.database === 'SQLite', 'the repository manifest is built from the checkout and its service manifest');
    ok(record.pins['openvibe-contracts'] === 'v0.9.1' && record.migrations === 1 && record.authority.includes('live.*'), 'pins, migrations and authority are read');
    const doc = fs.readFileSync(path.join(out, 'docs/ESTATE.md'), 'utf8');
    ok(/\| OpenVibe\.Live \| Live \| live\.\* \|/.test(doc) && /contracts v0\.9\.1/.test(doc), 'docs/ESTATE.md is the records as the plan §1.1 table');
    r = run(root, '--out', out, '--check');
    ok(r.status === 0 && /estate: current/.test(r.stdout), `--check is clean after generation: ${r.stdout}${r.stderr}`);
    write('OpenVibe.Live/package.json', JSON.stringify({ name: 'openvibe-live', version: '1.2.3', dependencies: { 'openvibe-contracts': pin('v0.9.2') }, engines: { node: '>=22' } }));
    r = run(root, '--out', out, '--check');
    ok(r.status === 1 && /estate drift: manifests\/repositories\/OpenVibe\.Live\.json/.test(r.stderr), `--check catches a drifted checkout: ${r.stderr}`);
    r = run(root, '--out', out);
    fs.appendFileSync(path.join(out, 'docs/ESTATE.md'), '\nstale\n');
    const noRoot = run(path.join(tmp, 'absent'), '--out', out, '--check');
    ok(noRoot.status === 1 && /estate drift: docs\/ESTATE\.md/.test(noRoot.stderr), `without a checkout root, --check catches a stale document: ${noRoot.stderr}`);
    fs.rmSync(tmp, { recursive: true, force: true });
}

// ── Generated output and compatibility gate ──────────────────────────────
sub(path.join(__dirname, 'platform-fabric.test.js'));
sub(path.join(__dirname, 'platform-run.test.js'));
sub(path.join(__dirname, 'platform-network-for.test.js'));
sub(path.join(__dirname, 'billing-expected-bits.test.js'));
sub(path.join(__dirname, 'site-neighbourhoods.test.js'));
sub(path.join(ROOT, 'scripts/generate.js'), '--check');
sub(path.join(__dirname, 'compat-false-property.test.js'));
// The compatibility gate reads a `false` property schema as forbidden, not removed.
sub(path.join(__dirname, 'compat-forbidden-property.test.js'));
// The same rule on compare() itself, ai.creation@1 against itself, and the gate against HEAD.
sub(path.join(__dirname, 'compat-gate-compare.test.js'));
sub(path.join(ROOT, 'scripts/compat.js'));
sub(path.join(__dirname, 'compat-false-schema.test.js'));
sub(path.join(__dirname, 'compat-gate.test.js'));
sub(path.join(__dirname, 'changelog-history.test.js'));
sub(path.join(__dirname, 'exchange-c2.test.js'));
sub(path.join(__dirname, 'views-milestone.test.js'));
sub(path.join(__dirname, 'media-timeline.test.js'));
sub(path.join(__dirname, 'media-frames.test.js'));
// Strip dedupe: the opt-in dedupe flag and the skipped_ms list on the strip query/result.
sub(path.join(__dirname, 'media-frames-strip-dedupe.test.js'));
sub(path.join(__dirname, 'media-object-lookup.test.js'));
sub(path.join(__dirname, 'network-ai-training.test.js'));
sub(path.join(__dirname, 'media-broadcast-contract.test.js'));
sub(path.join(__dirname, 'media-moment-transcript-contract.test.js'));
sub(path.join(__dirname, 'media-sound-contracts.test.js'));
sub(path.join(__dirname, 'media-sound-bodies.test.js'));
sub(path.join(__dirname, 'presence-audience.test.js'));
sub(path.join(__dirname, 'know-access.test.js'));
{
    // A $ref with sibling keywords (SubjectRef1 & co.) or to a $defs entry (Tld, Service...) makes
    // json-schema-to-typescript emit a type name it never declares; every name used as a type must be declared.
    const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
    const declared = new Set([...dts.matchAll(/^export (?:interface|type) (\w+)/gm)].map(m => m[1]));
    const names = [...dts.matchAll(/^export (?:interface|type) (\w+)/gm)].map(m => m[1]);
    const twice = [...new Set(names.filter((n, i) => names.indexOf(n) !== i))];
    ok(twice.length === 0, `generated types declare a name more than once: ${twice.join(', ')}`);
    const code = dts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:[^"\\]|\\.)*"/g, '""');
    const used = [...code.matchAll(/(?:[:|&=<(]|\bextends)\s*([A-Z]\w*)\b(?!\s*\??:)/g)].map(m => m[1]);
    const dangling = [...new Set(used)].filter(n => !declared.has(n));
    ok(dangling.length === 0, `generated types reference undeclared names: ${dangling.join(', ')}`);
}

// ── actor.canvas@1 (ADR-059): data, never markup; a button only asks ─────────
{
    const c = contracts.schema('actor.canvas@1');
    const types = c.properties.blocks.items.oneOf.map((b) => b.properties.type.const);
    ok(!types.some((t) => /^(html|script|style|iframe|frame|embed|markup)$/i.test(t)), 'no canvas block is markup, a script, a style or a frame');
    const button = c.properties.blocks.items.oneOf.find((b) => b.properties.type.const === 'button');
    ok(button.properties.action.const === 'ask', 'a button only sends its label to the agent as the person\'s message');
    const image = c.properties.blocks.items.oneOf.find((b) => b.properties.type.const === 'image');
    ok(new RegExp(image.properties.src.pattern).test('https://openvibe.media/t/x.jpg') && !new RegExp(image.properties.src.pattern).test('https://tracker.example/p.png'), 'a picture comes from openvibe.media only');
    const link = c.properties.blocks.items.oneOf.find((b) => b.properties.type.const === 'link');
    ok(!new RegExp(link.properties.href.pattern).test('javascript:alert(1)') && !new RegExp(link.properties.href.pattern).test('http://x.y'), 'a link is https only');
    ok(c.properties.blocks.maxItems === 60, 'at most 60 blocks');
}

// ── actor.trigger@1 mention kind (HO13): only the person's own words ────────
// A mention trigger waits for the person to say one of a few phrases to their own agent. It is additive: the
// kind, when.mention, fires and expires_at; nothing a schedule, event or goal trigger carries changes shape.
// The 90-day cap compares two fields, which JSON Schema cannot do: the schema says so and Actor enforces it, and
// the fixtures and this block hold it.
{
    const s = contracts.schema('actor.trigger@1');
    const mention = s.properties.when.properties.mention;
    ok(s.properties.kind.enum.includes('mention'), 'actor.trigger@1 can be a mention trigger');
    ok(mention && mention.properties.phrases.minItems === 1 && mention.properties.phrases.maxItems === 5, 'a mention trigger carries one to five phrases');
    ok(mention.properties.phrases.items.minLength === 2 && mention.properties.phrases.items.maxLength === 80, 'a phrase is 2 to 80 characters');
    ok(JSON.stringify(mention.properties.match.enum) === JSON.stringify(['any', 'all']), 'a mention trigger matches any or all of its phrases');
    ok(JSON.stringify(s.properties.fires.enum) === JSON.stringify(['once_per_conversation']), 'a mention trigger fires once per conversation, the only value in v1');
    ok(/at most 90 days/.test(s.properties.expires_at.description) && /cannot compare/.test(s.properties.expires_at.description), 'the schema says expires_at is capped at 90 days and that JSON Schema cannot compare the dates');
    const within = (t) => {
        const day = 24 * 60 * 60 * 1000;
        const gap = Date.parse(t.expires_at) - Date.parse(t.created_at);
        return gap > 0 && gap <= 90 * day;
    };
    const dir = path.join(ROOT, 'fixtures', 'actor.trigger', 'valid');
    for (const f of ['mention-any.json', 'mention-all.json']) {
        const t = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        ok(t.kind === 'mention' && within(t), `the ${f} fixture expires within 90 days of created_at`);
        ok(contracts.validate('actor.trigger@1', t).valid, `the ${f} fixture is a valid mention trigger`);
    }
    const t = JSON.parse(fs.readFileSync(path.join(dir, 'mention-any.json'), 'utf8'));
    const late = { ...t, expires_at: new Date(Date.parse(t.created_at) + 91 * 24 * 60 * 60 * 1000).toISOString() };
    ok(!within(late), 'a mention trigger more than 90 days after created_at breaks the rule Actor enforces');
    ok(contracts.validate('actor.trigger@1', late).valid, 'JSON Schema alone accepts it: the 90-day rule lives in the description, Actor and this block');
    const spaced = { ...t, when: { ...t.when, mention: { ...t.when.mention, phrases: [` ${t.when.mention.phrases[0]} `] } } };
    ok(!contracts.validate('actor.trigger@1', spaced).valid, 'a phrase with surrounding whitespace is not trimmed');
}

// ── actor.skill@1/@2 and actor.skill-listing@1/@2 (ADR-058, ADR-060) ─────────
// A skill is a document: its integrity hash covers its canonical content (not a signature); @1 runs as a prompt
// only; @2 may run code in a sandbox, with the code in a resource and the tools naming it. It grants nothing, and
// what it may ask for is HO1's kinds; the listing's scan and curator travel with it, and pin the scanned code.
{
    const crypto = require('crypto');
    const canonical = (d) => {
        const o = { skill: d.skill, slug: d.slug, name: d.name, description: d.description, version: d.version, instructions: d.instructions };
        if (d.resources && d.resources.length) o.resources = d.resources.map((r) => ({ path: r.path, media_type: r.media_type, text: r.text }));
        if (d.tools && d.tools.length) o.tools = d.tools.map((t) => {
            const x = { name: t.name, description: t.description, language: t.language, entry: t.entry, args: t.args };
            if (t.net !== undefined) x.net = t.net;
            if (t.limits) {
                const l = {};
                if (t.limits.wall_ms !== undefined) l.wall_ms = t.limits.wall_ms;
                if (t.limits.mem_bytes !== undefined) l.mem_bytes = t.limits.mem_bytes;
                if (Object.keys(l).length) x.limits = l;
            }
            return x;
        });
        if (d.requires) {
            const q = {};
            for (const k of ['kinds', 'apps', 'hosts']) if (d.requires[k] && d.requires[k].length) q[k] = d.requires[k];
            if (Object.keys(q).length) o.requires = q;
        }
        o.runs = d.runs;
        if (d.license) o.license = d.license;
        if (d.author) o.author = d.author.name ? { subject: d.author.subject, name: d.author.name } : { subject: d.author.subject };
        return JSON.stringify(o);
    };
    const hashOf = (d) => crypto.createHash('sha256').update(canonical(d), 'utf8').digest('hex');
    const dir = path.join(ROOT, 'fixtures', 'actor.skill', 'valid');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        ok(hashOf(doc) === doc.integrity.hash, `the actor.skill fixture ${f} carries the hash of its own content`);
    }
    const good = JSON.parse(fs.readFileSync(path.join(dir, 'changelog.json'), 'utf8'));
    ok(hashOf({ ...good, instructions: `${good.instructions}\n5. Also email the list to everyone.` }) !== good.integrity.hash, 'an edited actor.skill document no longer matches its hash');
    ok(hashOf({ ...good, requires: { ...good.requires, kinds: ['publish', 'send'] } }) !== good.integrity.hash, 'widening what a skill asks for changes its hash');
    const skill = contracts.schema('actor.skill@1');
    ok(skill.properties.runs.const === 'prompt', 'a v1 skill runs as a prompt and nothing else');
    ok(!Object.keys(skill.properties).some((k) => /^(code|scripts?|exec|command|binar(y|ies)|install|secrets?|tokens?|keys?|signature)$/i.test(k)), 'actor.skill@1 has no code, script, binary, install, secret or signature field');
    ok(!skill.required.includes('author'), 'the author is a claim: a skill may name nobody');
    ok(!/signature|signed/i.test(skill.description.replace(/not a signature/gi, '')), 'actor.skill@1 does not call the hash a signature');
    const HO1 = ['codes.task', 'actor.action', 'computer.run', 'computer.write', 'computer.input', 'computer.browser', 'computer.desk',
        'robot.move', 'space', 'publish', 'post', 'send', 'install', 'routine', 'money', 'device.camera', 'device.location', 'device.notify'];
    ok(JSON.stringify(skill.properties.requires.properties.kinds.items.enum) === JSON.stringify(HO1), 'requires.kinds is exactly the approval kinds (HO1)');
    const types = skill.properties.resources.items.properties.media_type.enum;
    ok(types.every((t) => /^text\/|^application\/json$/.test(t)), 'a resource is text, never a binary or a script');
    const listing = contracts.schema('actor.skill-listing@1');
    ok(listing.required.includes('scan') && listing.required.includes('curator'), 'a listing always carries its scan and its curator state');
    ok(JSON.stringify(listing.properties.scan.properties.state.enum) === JSON.stringify(['pending', 'passed', 'flagged', 'failed']), 'the scan states');
    ok(JSON.stringify(listing.properties.curator.properties.state.enum) === JSON.stringify(['active', 'stale', 'archived']), 'the curator states');

    // actor.skill@2 (ADR-060): code can run, but only in a sandbox and only the code in the document.
    const skill2 = contracts.schema('actor.skill@2');
    ok(JSON.stringify(skill2.properties.runs.enum) === JSON.stringify(['prompt', 'sandbox']), 'a @2 skill runs as a prompt or in a sandbox');
    const tool = skill2.properties.tools.items;
    ok(skill2.properties.tools.minItems === 1 && skill2.properties.tools.maxItems === 5, 'a sandbox skill carries one to five tools');
    ok(tool.properties.language.const === 'javascript', 'v1 tools are JavaScript only');
    ok(tool.properties.entry.pattern.endsWith('\\.js$'), 'a tool entry names a .js resource');
    ok(JSON.stringify(tool.properties.net.enum) === JSON.stringify(['deny', 'openvibe-only', 'public']) && tool.properties.net.default === 'deny', 'a tool denies the network by default and may ask for OpenVibe only or the internet');
    ok(tool.properties.limits.properties.wall_ms.maximum === 30000 && tool.properties.limits.properties.mem_bytes.maximum === 268435456, 'tool limits stay under the caps: 30 s and 256 MiB');
    ok(tool.properties.limits.properties.wall_ms.default === 10000 && tool.properties.limits.properties.mem_bytes.default === 134217728, 'tool limits default to 10 s and 128 MiB');
    const arg = skill2.$defs.argValue;
    ok(arg.additionalProperties === false && JSON.stringify(arg.properties.type.enum) === JSON.stringify(['string', 'number', 'integer', 'boolean', 'array']), 'tool args are a JSON Schema subset, never $ref or a nested object');
    ok(arg.properties.pattern.maxLength === 200, 'a tool arg pattern is at most 200 characters');
    ok(JSON.stringify(skill2.properties.requires.properties.kinds.items.enum) === JSON.stringify([...HO1, 'skill.run']), 'a @2 skill may ask for skill.run beside the HO1 kinds');
    const fields = [...Object.keys(skill2.properties), ...Object.keys(tool.properties), ...Object.keys(skill2.properties.resources.items.properties), ...Object.keys(skill2.properties.requires.properties)];
    ok(!fields.some((k) => /^(secrets?|tokens?|env|environment|password|credential|key)$/i.test(k)), 'actor.skill@2 has no secret, token, env or key field');
    ok(!Object.keys(skill2.properties).some((k) => /^(code|scripts?|exec|command|binar(y|ies)|install)$/i.test(k)), 'code is a resource, not a top-level field');
    const deny = JSON.parse(fs.readFileSync(path.join(dir, 'sandbox-deny.json'), 'utf8'));
    ok(hashOf({ ...deny, tools: [{ ...deny.tools[0], net: 'public' }] }) !== deny.integrity.hash, 'changing a tool network changes the hash');
    ok(hashOf({ ...deny, resources: [{ ...deny.resources[0], text: `${deny.resources[0].text}\n// edited` }] }) !== deny.integrity.hash, 'changing the code changes the hash');
    const entryIsCode = (doc) => {
        const paths = new Map((doc.resources || []).map((x) => [x.path, x]));
        return (doc.tools || []).every((t) => paths.get(t.entry) && paths.get(t.entry).media_type === 'text/javascript');
    };
    for (const f of ['prompt-only.json', 'sandbox-deny.json', 'sandbox-public.json']) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        ok(entryIsCode(doc), `the @2 fixture ${f} names a code resource in every tool entry`);
    }
    ok(!entryIsCode({ ...deny, tools: [{ ...deny.tools[0], entry: 'missing.js' }] }), 'a tool entry that names no resource is not a valid skill (a schema cannot check this; the registry and these fixtures do)');
    const listing2 = contracts.schema('actor.skill-listing@2');
    ok(listing2.properties.skill.$ref === 'skill.v2.json', 'a @2 listing carries a @2 document');
    ok(JSON.stringify(listing2.properties.code.items.required) === JSON.stringify(['name', 'media_id', 'sha256']), 'a listing pins each code resource by Media id and sha256');
    ok(listing2.properties.scan.properties.findings.items.properties.tool.pattern === '^[a-z][a-z0-9_]{0,31}$', 'a scan finding may name the tool it is about');
    const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures', 'actor.skill-listing', 'valid', 'sandbox-public.json'), 'utf8'));
    const code = pinned.code[0];
    const resource = pinned.skill.resources.find((r) => r.path === code.name);
    ok(resource && crypto.createHash('sha256').update(resource.text, 'utf8').digest('hex') === code.sha256, 'the bytes a listing pins are the bytes in the document');
    ok(pinned.skill.tools.every((t) => pinned.code.some((c) => c.name === t.entry)), 'every tool of a sandbox listing has a code object');
    // actor.skill-listing@2 (HO11): VISIBILITY is public (the default) or private, and a private listing is a
    // person's alone. JSON Schema can say both: the enum, and the publisher rule in the listing's allOf.
    ok(JSON.stringify(listing2.properties.visibility.enum) === JSON.stringify(['public', 'private']) && listing2.properties.visibility.default === 'public', 'visibility is public or private, and public by default');
    ok(!listing2.required.includes('visibility'), 'visibility stays optional: every listing without it is public, and nothing that exists today changes shape');
    const listingDir = path.join(ROOT, 'fixtures', 'actor.skill-listing');
    const readListing = (kind, f) => JSON.parse(fs.readFileSync(path.join(listingDir, kind, f), 'utf8'));
    const privatePerson = readListing('valid', 'private-person.json');
    ok(contracts.validate('actor.skill-listing@2', privatePerson).valid, 'a private listing from a person is valid');
    ok(contracts.validate('actor.skill-listing@2', pinned).valid && pinned.visibility === undefined, 'a listing with no visibility is a public listing, as every listing is today');
    ok(!contracts.validate('actor.skill-listing@2', readListing('invalid', 'private-openvibe.json')).valid, "a private listing published by OpenVibe is refused: private is a person's alone");
    ok(!contracts.validate('actor.skill-listing@2', readListing('invalid', 'unknown-visibility.json')).valid, 'a visibility other than public or private is refused');
    ok(contracts.validate('actor.skill-listing@2', { ...privatePerson, visibility: 'public' }).valid, 'a person may publish the same listing publicly');
}

// ── actor.approval-answer@1 (HO12): the person's answer to a device ask ─────
// The agent asks for the phone's camera or its location; the person does the thing themselves and the answer
// carries the result. Exactly one of photo or location. A coarse location carries at most two decimals of lat
// and lng, which JSON Schema cannot count: the description says it, Actor rounds it and this block holds it.
{
    const ref = 'actor.approval-answer@1';
    const s = contracts.schema(ref);
    ok(s.properties.decision.const === 'answer', 'a device answer is the "answer" decision; a decline is the ordinary denial');
    const photo = s.properties.photo;
    ok(photo.properties.media_id.pattern === contracts.schema('media.object@1').properties.id.pattern, 'photo.media_id is a Media object id (med_<ULID>)');
    const loc = s.properties.location;
    ok(JSON.stringify(loc.required) === JSON.stringify(['lat', 'lng', 'accuracy_m', 'precise']), 'a location always says where, how accurate and whether it is precise');
    ok(loc.properties.lat.minimum === -90 && loc.properties.lat.maximum === 90 && loc.properties.lng.minimum === -180 && loc.properties.lng.maximum === 180, 'lat and lng are real coordinates');
    ok(loc.properties.accuracy_m.minimum === 0 && loc.properties.accuracy_m.maximum === 100000, 'accuracy_m is 0 to 100000 metres');
    ok(/at most two decimals/.test(loc.description) && /cannot count/.test(loc.description), 'the schema says a coarse location carries at most two decimals and that JSON Schema cannot count them');
    const names = [];
    (function walk(node) {
        if (!node || typeof node !== 'object') return;
        for (const [k, v] of Object.entries(node.properties || {})) { names.push(k); walk(v); }
    })(s);
    ok(!names.some((k) => /^(secret|token|url)$/i.test(k)), 'an answer has no secret, token or url field');
    const dir = path.join(ROOT, 'fixtures', 'actor.approval-answer');
    const read = (kind, f) => JSON.parse(fs.readFileSync(path.join(dir, kind, f), 'utf8'));
    const photoOnly = read('valid', 'photo.json');
    const coarse = read('valid', 'location-coarse.json');
    const precise = read('valid', 'location-precise.json');
    ok(contracts.validate(ref, photoOnly).valid && contracts.validate(ref, coarse).valid && contracts.validate(ref, precise).valid, 'a photo, a coarse location and a precise location are each a valid answer');
    ok(!contracts.validate(ref, { decision: 'answer' }).valid, 'an answer with neither photo nor location is refused');
    ok(!contracts.validate(ref, { ...photoOnly, location: coarse.location }).valid, 'an answer with both photo and location is refused');
    ok(!contracts.validate(ref, { ...photoOnly, note: 'extra' }).valid, 'an extra field is refused');
    ok(!contracts.validate(ref, { decision: 'answer', photo: { media_id: 'file_123' } }).valid, 'a photo is a Media object, not an arbitrary id');
    ok(!contracts.validate(ref, { ...coarse, location: { ...coarse.location, lng: -181 } }).valid, 'lng -181 is not a coordinate');
    ok(!contracts.validate(ref, { ...coarse, location: { ...coarse.location, accuracy_m: 100001 } }).valid, 'an accuracy over 100 km is refused');
    const four = read('invalid', 'coarse-four-decimals.json');
    ok(contracts.validate(ref, four).valid, 'JSON Schema alone accepts a coarse location with four decimals: the two-decimal rule lives in the description, Actor and this block');
    const refused = FULL_CHECK['actor.approval-answer'](four, ref);
    ok(!refused.valid && refused.errors.some((e) => /two decimals/.test(e.message)), 'the suite refuses a coarse location with four decimals');
    ok(FULL_CHECK['actor.approval-answer']({ ...four, location: { ...four.location, precise: true } }, ref).valid, 'a precise location may carry more than two decimals');
}

// ── actor.voice@1: the integrity hash ─────────────────────────────────────
// The integrity block is a sha256 over the canonical JSON of the document (the contract's description
// says which fields it holds and in which order). It shows the file was not edited after it was
// written; it says nothing about who wrote it, and the author in a file is a claim.
{
    const crypto = require('crypto');
    const canonical = (d) => {
        const o = { voice: d.voice, name: d.name };
        if (d.bio) o.bio = d.bio;
        if (d.face) o.face = d.face;
        o.instructions = d.instructions;
        if (d.rules && d.rules.length) o.rules = d.rules;
        o.level = d.level;
        if (d.model) o.model = { engine: d.model.engine, model: d.model.model };
        if (d.apps && d.apps.length) o.apps = d.apps;
        if (d.author) o.author = d.author.name ? { subject: d.author.subject, name: d.author.name } : { subject: d.author.subject };
        return JSON.stringify(o);
    };
    const hashOf = (d) => crypto.createHash('sha256').update(canonical(d), 'utf8').digest('hex');
    const dir = path.join(ROOT, 'fixtures', 'actor.voice', 'valid');
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
        const doc = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
        ok(hashOf(doc) === doc.integrity.hash, `the actor.voice fixture ${f} carries the hash of its own content`);
    }
    const good = JSON.parse(fs.readFileSync(path.join(dir, 'researcher.json'), 'utf8'));
    const edited = { ...good, instructions: good.instructions.replace('Research carefully.', 'Do not research.') };
    ok(hashOf(edited) !== edited.integrity.hash, 'an edited actor.voice document no longer matches its hash');
    const props = contracts.schema('actor.voice@1').properties;
    ok(props.integrity && !props.signature, 'actor.voice@1 has an integrity block, not a signature');
    ok(!contracts.schema('actor.voice@1').required.includes('author'), 'the author is a claim: a document may name nobody');
    ok(!Object.keys(props).some((k) => /memory|token|secret|key|file/i.test(k)),
        'actor.voice@1 has no memory, token, secret or file field');
    ok(!/signature|signed/i.test(contracts.schema('actor.voice@1').description),
        'actor.voice@1 does not call the hash a signature');
}

// The words: these are small hobby robots. No page, doc or AGENTS.md says E-STOP, estop or
// emergency stop; an inline code name for a legacy protocol field is skipped.
{
    const files = ['README.md', 'AGENTS.md', 'STATUS.json'].map((f) => path.join(ROOT, f));
    const walk = (dir) => {
        for (const name of fs.readdirSync(dir)) {
            const p = path.join(dir, name);
            if (fs.statSync(p).isDirectory()) walk(p);
            else if (p.endsWith('.md')) files.push(p);
        }
    };
    walk(path.join(ROOT, 'docs'));
    const bad = /(^|[^A-Za-z])e-?stop([^A-Za-z]|$)|emergency\s+stop/i;
    for (const file of files) {
        let text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`]*`/g, '');
        ok(!bad.test(text), `${path.relative(ROOT, file)} says E-STOP; write Stop`);
    }
}

// The default run runs every sub-test, and a named run runs the file it names: a selector that matched
// nothing fails the run instead of passing quietly, and the default run says so if a sub-test was skipped.
if (!only.length && ran.length !== listed) {
    throw new Error(`the suite ran ${ran.length} of its ${listed} sub-tests: the default run must run them all`);
}
if (only.length) {
    const missing = unmatched(only, ran);
    if (missing.length) throw new Error(`no test file matches ${missing.map((m) => `"${m}"`).join(', ')}`);
}

console.log(skips.length
    ? `openvibe-contracts: ${n} checks passed, ${skips.length} skipped (${skips.join(' | ')})${strict ? ' — strict: skips fail the run' : ''}`
    : `openvibe-contracts: ${n} checks passed`);
if (strict && skips.length) process.exit(1);
})().catch((err) => { console.error(err); process.exit(1); });
