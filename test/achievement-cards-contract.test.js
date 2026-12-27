'use strict';
const assert = require('assert');
const { validate } = require('..');
const fs = require('fs');
const path = require('path');
for (const name of ['feed.achievement', 'quest.completed', 'community.achievement.changed']) {
    for (const kind of ['valid', 'invalid']) {
        for (const file of fs.readdirSync(path.join(__dirname, '../fixtures', name, kind))) {
            const value = require(path.join(__dirname, '../fixtures', name, kind, file));
            assert.strictEqual(validate(name, value).valid, kind === 'valid', `${name}/${kind}/${file}`);
        }
    }
}
console.log('achievement-cards-contract: named rewards, completion groups and ref-only refresh events validate');

for (const [service, type] of [['games', 'level'], ['games', 'achievement'], ['inventory', 'item']]) {
    assert.ok(validate('community.achievement.changed', { ref: { service, type, id: 'existing-public-item' } }).valid);
}
assert.strictEqual(validate('community.achievement.changed', { ref: { service: 'games', type: 'private-progress', id: 'not-public' } }).valid, false);
