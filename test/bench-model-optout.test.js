'use strict';
// bench.model.optout (Compare#258 review FIX (1)): the capability is registered and grantable, and
// its output schema validates the result the Bench opt-out endpoint answers.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const contracts = require('..');

const ROOT_DIR = path.join(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'manifests/capabilities/bench.model.optout.json'), 'utf8'));
assert.strictEqual(manifest.id, 'bench.model.optout');
assert.strictEqual(manifest.status, 'active');
assert.ok(manifest.implementedBy.includes('POST /api/v1/models/:model/opt-out'), 'names the Bench route');
assert.strictEqual(manifest.outputSchema, 'bench.model-optout@1');

assert.strictEqual(contracts.capabilities.check({ cap: ['bench.model.optout'] }, 'bench.model.optout').allowed, true, 'a grant of the capability is honoured');
assert.strictEqual(contracts.capabilities.check({ cap: [] }, 'bench.model.optout').allowed, false, 'no grant, no access');

assert.ok(contracts.schema('bench.model-optout@1'), 'output schema resolves in the catalog');
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2', opt_out: true }).valid, true);
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2' }).valid, false, 'opt_out is required');
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2', opt_out: true, extra: 1 }).valid, false, 'no extra keys');

console.log('bench.model.optout: capability registered, grantable, schema validates');
