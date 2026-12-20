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
const route = 'POST /api/v1/models/:model/opt-out';
assert.ok(manifest.implementedBy.includes(route), 'names the Bench route');
assert.strictEqual(manifest.routeSchemas[route].requestBodyRequired, true, 'the operation, not its schema, declares a required body');
assert.ok(manifest.permissions.includes('bench:models:optout'), 'preserves the named permission');
assert.strictEqual(manifest.outputSchema, 'bench.model-optout@1');

// The capability schema must allow the route hint without opening the route override object.
const validCapability = (routeSchema) => contracts.validate('capabilities.capability@1', {
    ...manifest, routeSchemas: { [route]: routeSchema },
}).valid;
assert.strictEqual(validCapability(manifest.routeSchemas[route]), true, 'required body hint is a valid capability');
assert.strictEqual(validCapability({ requestBodyRequired: false }), true, 'explicitly optional body hint is valid');
assert.strictEqual(validCapability({}), true, 'omitting the body hint remains valid');
for (const value of ['true', 1, null]) {
    assert.strictEqual(validCapability({ requestBodyRequired: value }), false, 'the body hint is Boolean only');
}
assert.strictEqual(validCapability({ unknown: true }), false, 'other undeclared overrides are still rejected');

assert.strictEqual(contracts.capabilities.check({ cap: ['bench.model.optout'] }, 'bench.model.optout').allowed, true, 'a grant of the capability is honoured');
assert.strictEqual(contracts.capabilities.check({ cap: [] }, 'bench.model.optout').allowed, false, 'no grant, no access');

assert.ok(contracts.schema('bench.model-optout@1'), 'output schema resolves in the catalog');
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2', opt_out: true }).valid, true);
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2' }).valid, false, 'opt_out is required');
assert.strictEqual(contracts.validate('bench.model-optout@1', { model: 'beta-2', opt_out: true, extra: 1 }).valid, false, 'no extra keys');

// Review FIX (Contracts#552 round 2): the input schema must be the published boolean
// opt_out request schema — common.no-body@1 rejected both Boolean values and accepted {},
// which Bench 400s, and made generated OpenAPI omit the required request body.
assert.strictEqual(manifest.inputSchema, 'bench.model-optout-request@1', 'input schema is the published request schema, not common.no-body@1');
assert.ok(contracts.schema('bench.model-optout-request@1'), 'input schema resolves in the catalog');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', { opt_out: true }).valid, true, 'opt_out true accepted');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', { opt_out: false }).valid, true, 'opt_out false accepted');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', undefined).valid, false, 'absent body rejected');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', {}).valid, false, 'missing opt_out rejected (Bench 400s)');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', { opt_out: 'true' }).valid, false, 'nonboolean opt_out rejected');
assert.strictEqual(contracts.validate('bench.model-optout-request@1', { opt_out: 1 }).valid, false, 'numeric opt_out rejected');

console.log('bench.model.optout: capability registered, grantable, input+output schemas validate');
