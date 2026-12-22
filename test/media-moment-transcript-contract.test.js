'use strict';

const assert = require('node:assert/strict');
const c = require('..');
const sample = (name) => require(`../fixtures/media.${name}/valid/example.json`);

for (const name of ['moment.created', 'transcript.ready']) {
    const ev = `media.${name}`;
    const payload = sample(name);
    assert.ok(c.validate(`${ev}@1`, payload).valid, `${ev} valid example must validate`);
    assert.ok(!c.validate(`${ev}@1`, {}).valid, `${ev} empty must not validate`);
    assert.equal(c.resolve(`${ev}@1`).visibility, 'internal');
    assert.ok(c.services.get('media').eventsProduced.includes(ev), `${ev} must be produced by media`);
}

const moment = sample('moment.created');
for (const window of [
    { from_ms: moment.to_ms, to_ms: moment.to_ms },               // empty
    { from_ms: moment.to_ms, to_ms: moment.from_ms },             // reversed
]) {
    const bad = c.validate('media.moment.created@1', { ...moment, ...window });
    assert.equal(bad.valid, false, `moment window ${JSON.stringify(window)} must be refused`);
    assert.equal(bad.errors[0].path, '/to_ms');
    assert.match(bad.errors[0].message, /greater than from_ms/);
}
const refused = require('../fixtures/media.moment.created/invalid/reversed-window.json');
assert.equal(c.validate('media.moment.created@1', refused).valid, false, 'reversed-window fixture must be refused');
