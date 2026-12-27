'use strict';
const assert = require('node:assert/strict');
const c = require('..');
for (const id of ['network.profile-picture', 'network.profile-picture-list', 'network.profile-picture-sharing']) {
    assert.equal(c.validate(id + '@1', require('../fixtures/' + id + '/valid/example.json')).valid, true, id);
    assert.equal(c.validate(id + '@1', require('../fixtures/' + id + '/invalid/example.json')).valid, false, id + ' rejects extra data or a second thread');
}
const p = require('../fixtures/network.profile-picture/valid/example.json');
assert.equal(c.validate('network.profile-picture@1', { ...p, ref: { ...p.ref, id: p.object_id } }).valid, true, 'new object keys and historical numeric keys both keep their original interactions');
for (const key of ['email', 'bio', 'role', 'location', 'avatar_reuse_allowed']) {
    assert.equal(c.validate('network.profile-picture@1', { ...p, [key]: 'private' }).valid, false, key + ' is not part of this public projection');
}
console.log('Public picture references preserve interaction keys and reject private profile data');
