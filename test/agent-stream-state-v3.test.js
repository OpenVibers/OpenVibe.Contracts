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
assert.strictEqual(contracts.validate('live.agent-stream-state@2', poll({ plays: { wipe_requested_at: T1, wipe_request_id: 'wrq_9f2ab41c07', wipe_receipt: 'wrp_51cd77a209be31f0aa', wiped_at: null } })).valid, false,
    'a plays-bearing poll is still rejected under @2 (the desk bug v3 fixes)');

// Pause: cleared, owner-set, moderator-set (a moderator may not resume an owner pause; both ride the poll).
valid3(poll({ pause: null }), 'cleared pause validates');
valid3(poll({ pause: { by: '@owner', role: 'owner' } }), 'owner pause validates');
valid3(poll({ pause: { by: '@mod', role: 'moderator' } }), 'moderator pause validates');

// Wipe: none, pending (pressed, awaiting the desk's one-use receipt), confirmed (receipt consumed).
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: null, wipe_receipt: null, wiped_at: null } }), 'no wipe validates');
valid3(poll({ plays: { wipe_requested_at: T1, wipe_request_id: 'wrq_9f2ab41c07', wipe_receipt: 'wrp_51cd77a209be31f0aa', wiped_at: null } }), 'pending wipe validates');
valid3(poll({ plays: { wipe_requested_at: null, wipe_request_id: 'wrq_9f2ab41c07', wipe_receipt: null, wiped_at: T2 } }), 'confirmed wipe validates (the correlation id persists)');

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
    plays_wipe_request_id: 'wrq_9f2ab41c07',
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
const v3Block = dts.slice(dts.indexOf('interface LiveAgentStreamStateV3'));
assert.ok(v3Block.slice(0, 4000).includes('wipe_receipt'), 'the v3 type carries the wipe receipt');
assert.ok(v3Block.slice(0, 4000).includes('wipe_request_id'), 'the v3 type carries the wipe correlation id');

const openapi = JSON.parse(fs.readFileSync(path.join(ROOT, 'generated/openapi/live.json'), 'utf8'));
const stateOp = openapi.paths['/api/streams/agent/{id}/state'].get;
const stateRef = stateOp.responses['2XX'].content['application/json'].schema.$ref;
assert.strictEqual(stateRef, '#/components/schemas/live.agent-stream-state.v3', 'OpenAPI /state answers the v3 state contract, not the publish ticket');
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

console.log('agent-stream-state v3: all modes, pauses and wipe states validate; v1 rows carry room/scene'); console.log('agent-stream-state: generated TypeScript and OpenAPI /state publish the v3 contract');
