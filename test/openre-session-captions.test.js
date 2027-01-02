'use strict';
/**
 * openre.session.captions: the one grant that lets a service hand over a live session's caption lines
 * (PUT /api/v1/sessions/:id/captions, OpenRestream #745, docs/captions.md). OpenVibe.Live's client needs this one,
 * not openre.session.end or openre.output.write; until it is released OpenRestream refuses Live as capability.unknown.
 */
const assert = require('node:assert/strict');
const c = require('..');

const ROUTE = 'PUT /api/v1/sessions/:id/captions';
const cap = c.capabilities.get('openre.session.captions');
assert.ok(cap, 'openre.session.captions is registered');
assert.deepEqual([cap.owner, cap.status, cap.visibility], ['openre', 'active', 'first-party']);
assert.deepEqual(cap.implementedBy, [ROUTE], 'it covers exactly the captions PUT');
assert.deepEqual(cap.resourceConstraints, ['owner'], "only the person's own sessions");
assert.deepEqual(cap.events, []);
assert.equal(cap.inputSchema, 'openre.session-captions-request@1');
assert.equal(cap.outputSchema, 'openre.session-captions-result@1');
assert.ok(c.services.get('openre').capabilities.includes('openre.session.captions'), 'the OpenRestream service manifest lists it');

const routeOwners = c.capabilities.manifests.filter((m) => (m.implementedBy || []).some((r) => /\/sessions\/:id\/captions$/.test(r)));
assert.deepEqual(routeOwners.map((m) => m.id), ['openre.session.captions'], 'only openre.session.captions names the route');

// The grant is narrow both ways: it carries no other OpenRestream grant, and none of the session grants carries it.
const allowed = (grants, id) => c.capabilities.check({ cap: grants }, id).allowed;
assert.equal(allowed(['openre.session.captions'], 'openre.session.captions'), true, 'the grant passes');
for (const other of ['openre.session.read', 'openre.session.end', 'openre.output.read', 'openre.output.write', 'openre.stream.write', 'openre.chat.write']) {
    assert.equal(allowed(['openre.session.captions'], other), false, `the captions grant does not carry ${other}`);
    assert.equal(allowed([other], 'openre.session.captions'), false, `${other} does not carry the captions grant`);
}
assert.equal(allowed(['live.*'], 'openre.session.captions'), false, "Live's own family grant does not reach it");

// The body: 1 to 50 lines of { at, text, lang }, the forms OpenRestream's server/captions/lines.js reads.
const line = { at: 1767340800000, text: 'Welcome back', lang: 'en' };
const body = (lines) => c.validate('openre.session-captions-request@1', { lines }).valid;
assert.equal(body([line]), true, 'one line fits');
assert.equal(body([{ ...line, at: '2027-01-02T10:00:00.000Z' }]), true, 'at may be an ISO time');
for (const lang of ['pt-BR', 'pt-br', 'zh-Hant-TW', 'yue']) assert.equal(body([{ ...line, lang }]), true, `${lang} is a language tag`);
assert.equal(body(Array.from({ length: 50 }, (_, i) => ({ ...line, at: line.at + i }))), true, '50 lines fit');
assert.equal(body(Array.from({ length: 51 }, (_, i) => ({ ...line, at: line.at + i }))), false, '51 lines are refused (400)');
assert.equal(body([]), false, 'no lines are refused (400)');
assert.equal(body([{ ...line, text: 'x'.repeat(500) }]), true, '500 characters fit');
assert.equal(body([{ ...line, text: 'x'.repeat(501) }]), false, 'over 500 characters is too_long');
assert.equal(body([{ ...line, text: '' }]), false, 'a line has words');
for (const at of [0, -1, 1.5, 'yesterday', null]) assert.equal(body([{ ...line, at }]), false, `${JSON.stringify(at)} is not a time`);
for (const lang of ['English', 'e', 'en_US', '', 'en-' + 'x'.repeat(20)]) assert.equal(body([{ ...line, lang }]), false, `${JSON.stringify(lang)} is not a language tag`);
for (const k of ['at', 'text', 'lang']) {
    const { [k]: _, ...rest } = line;
    assert.equal(body([rest]), false, `a line needs ${k}`);
}
assert.equal(body([{ ...line, speaker: 'usr_1' }]), false, 'a line carries nothing but when, words and language');

// The answer counts lines and says why one was left out; it never carries the words.
const answer = (a) => c.validate('openre.session-captions-result@1', a).valid;
assert.equal(answer({ kept: 2, already: 0, left_out: [] }), true);
for (const why of ['not_a_line', 'bad_time', 'bad_lang', 'empty', 'too_long', 'too_late', 'ahead', 'too_many']) {
    assert.equal(answer({ kept: 0, already: 0, left_out: [{ index: 0, why }] }), true, `${why} is a reason`);
}
assert.equal(answer({ kept: 0, already: 0, left_out: [{ index: 0, why: 'offensive' }] }), false, 'no other reason');
assert.equal(answer({ kept: 0, already: 0, left_out: [{ index: 0, why: 'empty', text: 'x' }] }), false, 'a left-out line is its index, not its words');
assert.equal(answer({ kept: 1, already: 0 }), false, 'left_out is always there');

console.log('openre-session-captions: openre.session.captions covers only PUT /api/v1/sessions/:id/captions');
