'use strict';
/**
 * live.agent-stream-state@3 + live.agent-stream@1 (Contracts#555 review rounds): the payloads a
 * validating desk and list reader actually poll, built field-for-field as Live emits them
 * (GET /:id/state: viewers/encode/mode/paused/paused_by/paused_by_role/curtain/ends_at/lines/
 * voice/captions_url, plus the S6 plays wipe state; v1 rows as service.publicView emits them).
 *
 * Old-red/new-green: on the pre-fix schemas a copilot or chatplays poll is rejected whole at
 * voice.mode (the enum carried only watch/narrated), so the desk dropped pause and wipe with it;
 * a real v1 row is rejected for chat_room/robot_scene; the generated TypeScript carried no v3
 * type (all three state schemas shared one title and the generator keeps the first); and the
 * OpenAPI /state operation described the publish-ticket response behind creation-field query
 * parameters. This file is wired into test/run.js so hosted npm test runs it.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('../index.js');

const ROOT = path.join(__dirname, '..');
const valid3 = (value, msg) => assert.strictEqual(contracts.validate('live.agent-stream-state@3', value).valid, true, msg);
const invalid3 = (value, msg) => assert.strictEqual(contracts.validate('live.agent-stream-state@3', value).valid, false, msg);

// A state poll exactly as Live's deskOrOwner handler composes it (voice.voiceState + plays.playsState).
function poll({ mode = 'chatplays', pause = null, plays = null } = {}) {
    const out = {
        viewers: 3,
        encode: true,
        mode,
        paused: !!pause,
        paused_by: pause ? pause.by : null,
        paused_by_role: pause ? pause.role : null,
        curtain: { up: false, since: null },
        ends_at: '2026-12-20T13:00:00.000Z',
        lines: [],
        voice: {
            mode,
            personality: 'calm',
            voice: 'gary',
            muted: false,
            own: false,
            own_consent_at: null,
            paused: null,
        },
        captions_url: 'https://openvibe.live/agent-streams/ags_x/captions.vtt',
    };
    if (plays) out.plays = plays;
    return out;
}

const T1 = '2026-12-20T12:00:00.000Z';
const T2 = '2026-12-20T12:01:00.000Z';

// All four real modes validate (copilot and chatplays were rejected at voice.mode before).
for (const mode of ['watch', 'narrated', 'copilot', 'chatplays']) valid3(poll({ mode }), `${mode} poll validates under @3`);
assert.strictEqual(contracts.validate('live.agent-stream-state@2', poll({ plays: { wipe_requested_at: T1, wipe_request_id: 'wrq_9f2ab41c0701', wipe_receipt: 'wrp_51cd77a209be31f0aa', wiped_at: null } })).valid, false,
    'a plays-bearing poll is still rejected under @2 (the desk bug v3 fixes)');

// Pause: cleared, owner-set, moderator-set (a moderator may not resume an owner pause; both ride the poll).
valid3(poll({ pause: null }), 'cleared pause validates');
valid3(poll({ pause: { by: '@owner', role: 'owner' } }), 'owner pause validates');
valid3(poll({ pause: { by: '@mod', role: 'moderator' } }), 'moderator pause validates');

// Wipe: none, pending (pressed, awaiting the desk's one-use receipt), confirmed (receipt consumed).
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: null, wipe_receipt: null, wiped_at: null } }), 'no wipe validates');
valid3(poll({ plays: { wipe_requested_at: T1, wipe_request_id: 'wrq_9f2ab41c0701', wipe_receipt: 'wrp_51cd77a209be31f0aa', wiped_at: null } }), 'pending wipe validates');
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: 'wrq_9f2ab41c0701', wipe_receipt: null, wiped_at: T2 } }), 'confirmed wipe validates (the correlation id persists)');

// Overlapping requests and delayed polls: the id carries acceptance → confirmation, and a newer
// press supersedes by replacing it — a poll that still shows your id with wiped_at stamped is your
// completed wipe; a newer id means yours was superseded (or completed before the newer press).
const R1 = 'wrq_111111111111';
const R2 = 'wrq_222222222222';
valid3(poll({ plays: { wipe_requested_at: T1, wipe_request_id: R1, wipe_receipt: 'wrp_aaaaaaaaaaaaaaaaaa', wiped_at: null } }), 'R1 pending validates');
valid3(poll({ plays: { wipe_requested_at: T1, wipe_request_id: R2, wipe_receipt: 'wrp_bbbbbbbbbbbbbbbbbb', wiped_at: null } }), 'R2 supersedes R1 pending validates');
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: R2, wipe_receipt: null, wiped_at: T2 } }), 'delayed poll: R2 completed, id still R2');
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: null, wipe_receipt: null, wiped_at: null } }), 'before any wipe the id is null');
invalid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: null, wipe_receipt: null, wiped_at: null, surprise: 1 } }), 'plays stays closed: unknown fields still fail');

// v1 rows: chat_room and robot_scene are real publicView output; the wipe receipt never rides a list row.
const rowBase = JSON.parse(fs.readFileSync(path.join(ROOT, 'fixtures/live.agent-stream/valid/live-unlisted.json'), 'utf8'));
const realRow = {
    ...rowBase,
    mode: 'chatplays',
    chat_room: `agent:${rowBase.id}`,
    robot_scene: { robot_id: 'rob_1', label: 'Robot camera', embed_url: 'https://openvibe.bot/robots/rob_1/embed' },
    plays_wipe_request_id: 'wrq_9f2ab41c0701',
    plays_wipe_requested_at: T1,
    plays_wiped_at: null,
};
assert.strictEqual(contracts.validate('live.agent-stream@1', realRow).valid, true, 'a real v1 row with chat_room and robot_scene validates');
assert.strictEqual(contracts.validate('live.agent-stream@1', { ...realRow, plays_wipe_receipt: 'wrp_51cd77a209be31f0aa' }).valid, false,
    'the desk confirmation receipt never appears on a v1 list row (closed schema refuses it)');
assert.strictEqual(contracts.validate('live.agent-stream@1', { ...rowBase, robot_scene: null, chat_room: null }).valid, true,
    'private rows without a room or robot still validate');

// Generated outputs are usable: v3 is published in TypeScript (v1 keeps the bare name), and the
// OpenAPI /state operation answers the state contract with no creation-field query parameters.
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(dts.includes('interface LiveAgentStreamStateV3'), 'TypeScript publishes LiveAgentStreamStateV3');
assert.ok(dts.includes('interface LiveAgentStreamStateV2'), 'TypeScript publishes LiveAgentStreamStateV2');
assert.ok(dts.includes('interface LiveAgentStreamState '), 'TypeScript keeps the v1 LiveAgentStreamState name');
const typeBlock = (name) => dts.split('export interface ' + name + ' {')[1].split('\n}')[0];
const v3Block = typeBlock('LiveAgentStreamStateV3');
assert.ok(v3Block.includes('wipe_receipt: string | null'), 'the v3 type carries the wipe receipt');
assert.ok(v3Block.includes('wipe_request_id: string | null'), 'the v3 type carries the wipe correlation id');

const openapi = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/openapi/live.json'), 'utf8'));
const stateOp = openapi.paths['/api/streams/agent/{id}/state'].get;
const schemaRef = (name) => '#/components/schemas/' + name;
const stateRefs = stateOp.responses['200'].content['application/json'].schema.anyOf.map((r) => r.$ref);
assert.deepStrictEqual(stateRefs, [schemaRef('live.agent-stream-owner-state.v1'), schemaRef('live.agent-stream-state.v3')],
    'same GET but separate owner and desktop response schemas');
assert.strictEqual(stateOp['x-openvibe-ticket-output'].$ref, schemaRef('live.agent-stream-state.v3'), 'only the ticket gets v3 desk output');
assert.ok(stateOp.security.some((s) => 'personSession' in s) && stateOp.security.some((s) => 'openvibeToken' in s));
assert.ok(openapi.components.schemas['live.agent-stream-state.v3'].properties.voice, 'the v3 component rides in the document');
const queryParams = (stateOp.parameters || []).filter((p) => p.in === 'query');
assert.deepStrictEqual(queryParams.map((p) => p.name), ['after'], 'the only query parameter on /state is the line cursor');
assert.strictEqual(queryParams[0].required, false, 'the cursor is optional (omitted reads from the beginning)');
assert.strictEqual(stateOp['x-openvibe-input'].$ref, '#/components/schemas/live.agent-stream-state-request.v1', 'the cursor rides its own request contract');
assert.ok(openapi.components.schemas['live.agent-stream-state-request.v1'].properties.after, 'the request component declares after');
assert.ok((stateOp.security || []).some((s) => 'publishTicket' in s), 'the desk publish ticket is declared as a caller on /state');
assert.ok(openapi.components.securitySchemes.publishTicket, 'the publishTicket scheme is defined');
const createOp = openapi.paths['/api/streams/agent'].post;
assert.ok(!(createOp.security || []).some((s) => 'publishTicket' in s), 'ticket auth is scoped to /state, not the publish routes');
assert.strictEqual(contracts.validate('live.agent-stream-state-request@1', { after: 41 }).valid, true, 'a cursor request validates');
assert.strictEqual(contracts.validate('live.agent-stream-state-request@1', { after: -1 }).valid, false, 'a negative cursor is refused');
assert.strictEqual(contracts.validate('live.agent-stream-state-request@1', {}).valid, true, 'an absent cursor validates');


const ok = (schema, body) => assert.strictEqual(contracts.validate(schema, body).valid, true, schema + ' accepts expected fixture');
const no = (schema, body) => assert.strictEqual(contracts.validate(schema, body).valid, false, schema + ' rejects unexpected fixture');
const ownerState = 'live.agent-stream-owner-state@1';
const playsResult = 'live.agent-stream-plays-settings-result@1';
const T3 = '2026-12-20T12:02:00.000Z';
const P1 = { wipe_requested_at: T1, wipe_request_id: R1, wiped_at: null };
const P2 = { wipe_requested_at: T3, wipe_request_id: R2, wiped_at: T2 };
const D2 = { wipe_requested_at: null, wipe_request_id: R2, wiped_at: T3 };
const OLD = { wipe_requested_at: null, wipe_request_id: null, wiped_at: T1 };
const Q1 = 'wrp_aaaaaaaaaaaaaaaaaa';
const Q2 = 'wrp_bbbbbbbbbbbbbbbbbb';
const byTicket = (value, receipt) => poll({ plays: { ...value, wipe_receipt: receipt } });
const byOwner = (value) => poll({ plays: value });
for (const [publicWipe, receipt] of [[P1, Q1], [P2, Q2], [D2, null], [OLD, null]]) {
    ok(ownerState, byOwner(publicWipe));
    valid3(byTicket(publicWipe, receipt), 'desk state with the correctly scoped receipt');
    no(ownerState, byTicket(publicWipe, receipt)); // even a null internal receipt key must not ride this projection
    invalid3(byOwner(publicWipe), 'the desk response must explicitly carry its receipt field');
}
invalid3(byTicket(P2, null), 'pending newer request needs its own receipt, despite a previous completed stamp');
invalid3(byTicket(D2, Q2), 'confirmation consumes the receipt');
no(ownerState, byOwner({ ...P1, wipe_request_id: null }));
no(ownerState, byOwner({ ...D2, wiped_at: null }));
no(ownerState, byOwner({ ...P1, wipe_request_id: Q1 }));
invalid3(byTicket(P1, R1), 'the public correlation id is not the internal receipt');

// The documented state interpretation is only a projection rule, not a test of Live's transaction.
function projectedCompletion(expected, plays) {
    return plays.wipe_request_id === expected && plays.wipe_requested_at === null && plays.wiped_at !== null;
}
assert.equal(projectedCompletion(R1, P2), false, 'a newer pending request never proves the earlier request completed');
assert.equal(projectedCompletion(R2, P2), false, 'a newer pending request can carry an older completed stamp');
assert.equal(projectedCompletion(R1, D2), false, 'a different ID never confirms the accepted request');
assert.equal(projectedCompletion(R2, D2), true, 'the same accepted ID confirms only with its pending timestamp cleared');
assert.equal(projectedCompletion(R2, D2), true, 'duplicate reads of a confirmation remain stable');
assert.equal(projectedCompletion(R2, OLD), false, 'legacy timestamps are informative but not confirmation');

const settings = { plays: { ...P2, time_box_minutes: 20, cap_cents: 150, spent_cents: 10, armed: true, armed_at: T1,
    queue: { requests: [], current: null, reported_at: null } } };
ok(playsResult, settings);
no(playsResult, { plays: { ...settings.plays, wipe_receipt: Q2 } });
const playsOp = openapi.paths['/api/streams/agent/{id}/plays'].put;
assert.ok(!playsOp.security.some((s) => 'publishTicket' in s));
assert.strictEqual(playsOp.responses['200'].content['application/json'].schema.$ref, schemaRef('live.agent-stream-plays-settings-result.v1'));

const controlIn = 'live.agent-stream-control-request@1', controlOut = 'live.agent-stream-control-result@1';
for (const [op, key] of [['pause', 'paused'], ['curtain', 'up'], ['mute', 'muted'], ['end', null], ['wipe', null]]) {
    ok(controlIn, { control: op });
    if (key) for (const b of [true, false]) ok(controlIn, { control: op, [key]: b });
    for (const other of ['paused', 'up', 'muted'].filter((k) => k !== key)) no(controlIn, { control: op, [other]: true });
}
no(controlIn, {}); no(controlIn, { control: 'wipe', wipe_receipt: Q1 }); no(controlIn, { control: 'unknown' });
const response = { control: { control: 'wipe', by: { handle: 'owner', role: 'owner' }, at: T1, stream: rowBase.id, paused_by: null },
    paused: false, paused_by: null, curtain: { up: true }, muted: false, state: 'live', wipe_request_id: R1 };
ok(controlOut, response); ok(controlOut, { ...response, control: { ...response.control, by: { handle: 'moderator', role: 'moderator' } } });
no(controlOut, { ...response, wipe_request_id: null }); no(controlOut, { ...response, wipe_receipt: Q1 });
no(controlOut, { ...response, wipe_request_id: Q1 }); no(controlOut, { ...response, wiped_at: T3 });
const { wipe_request_id: _acceptance, ...ordinary } = response;
no(controlOut, ordinary);
ok(controlOut, { ...ordinary, control: { ...ordinary.control, control: 'end' }, state: 'ended' });
no(controlOut, { ...response, control: { ...response.control, control: 'end' }, state: 'ended' });
ok('live.agent-stream-route-error@1', { error: 'Wipe needs a live chatplays stream', code: 'wipe_not_chatplays' });
no('live.agent-stream-route-error@1', { error: 'refused', code: 'wipe_not_chatplays', wipe_receipt: Q1 });
const controlOp = openapi.paths['/api/streams/agent/{id}/control'].post;
assert.deepStrictEqual(controlOp.security, [{ personBearer: [] }, { personSession: [] }], 'person authentication only for /control');
assert.strictEqual(controlOp.requestBody.required, true);
assert.strictEqual(controlOp.requestBody.content['application/json'].schema.$ref, schemaRef('live.agent-stream-control-request.v1'));
assert.strictEqual(controlOp.responses['200'].content['application/json'].schema.$ref, schemaRef('live.agent-stream-control-result.v1'));
assert.strictEqual(controlOp.responses.default.content['application/json'].schema.$ref, schemaRef('live.agent-stream-route-error.v1'));
assert.ok(createOp.responses['2XX'] && !createOp.security.some((x) => 'personSession' in x), 'creation route remains unchanged');
assert.ok(dts.includes('interface LiveAgentStreamOwnerState'));
assert.ok(!typeBlock('LiveAgentStreamOwnerState').includes('wipe_receipt'));
assert.ok(typeBlock('LiveAgentStreamOwnerState').includes('wipe_request_id: string | null'));
assert.ok(typeBlock('LiveAgentStreamPlaysSettingsResult').includes('wipe_request_id: string | null'));
assert.ok(!typeBlock('LiveAgentStreamPlaysSettingsResult').includes('wipe_receipt'));
ok('live.agent-stream-plays-settings-request@1', { go: false, cap_cents: 0 });
no('live.agent-stream-plays-settings-request@1', { go: false });
ok('live.agent-stream-state-request@1', { after: 0 }); no('live.agent-stream-state-request@1', { after: 1.5 });
for (const legacy of ['live.agent-stream-state@1', 'live.agent-stream-state@2']) {
    const state = { viewers: 0, encode: false, curtain: { up: false }, ends_at: null };
    ok(legacy, state);
    no(legacy, { ...state, plays: { ...OLD } });
}

console.log('agent-stream-state v3: all modes, pauses and wipe states validate; v1 rows carry room/scene'); console.log('agent-stream-state: generated TypeScript and OpenAPI /state publish the v3 contract');
