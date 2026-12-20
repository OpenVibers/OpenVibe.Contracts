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
