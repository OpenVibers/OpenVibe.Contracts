'use strict';
// S10 (Report#468 pre-review): report.ai-usage-result@2 and report.ai-usage-me-result@3 publish the effort
// group. Effort rows carry cost_per_call; legacy groups, totals and by_paid_by keep the v1/v2 shapes, and the
// old majors still refuse an effort response.
const assert = require('assert');
const contracts = require('..');

const effortOperator = {
    group: 'effort',
    usage: [{ group: 'effort', key: 'low', calls: 2, cost_per_call: 0.001, people: 'fewer than 10', input: 1, output: 1, reasoning: 0, cache_read: 0, cache_write: 0, list_cost_usd: 0.004, charged_usd: 0.002, fee_usd: 0, cache_saved_usd: 0 }],
    totals: { calls: 2, input: 1, output: 1, reasoning: 0, cache_read: 0, cache_write: 0, list_cost_usd: 0.004, charged_usd: 0.002, fee_usd: 0, cache_saved_usd: 0 },
};
assert.ok(contracts.validate('report.ai-usage-result@2', effortOperator).valid, 'effort operator response validates at @2');
assert.ok(!contracts.validate('report.ai-usage-result@1', effortOperator).valid, 'effort operator response still fails the closed @1');
const legacyOperator = { group: 'day', usage: [{ group: 'day', key: '2026-10-31', calls: 1, people: 'fewer than 10', input: 1, output: 1, reasoning: 0, cache_read: 0, cache_write: 0, list_cost_usd: 0, charged_usd: 0, fee_usd: 0, cache_saved_usd: 0 }], totals: effortOperator.totals };
assert.ok(contracts.validate('report.ai-usage-result@2', legacyOperator).valid, 'legacy operator response stays valid at @2');

const measure = { calls: 2, input_tokens: 1, output_tokens: 1, cached_tokens: 0, cache_write_tokens: 0, cost_usd: 0.004, fee_usd: 0, charged_usd: 0.002, saved_usd: 0 };
const effortMine = { group: 'effort', rows: [{ key: 'low', cost_per_call: 0.001, ...measure }], totals: measure, by_paid_by: { own_key: measure }, insights: ['x'], source: 'raw' };
assert.ok(contracts.validate('report.ai-usage-me-result@3', effortMine).valid, 'effort personal response validates at @3');
assert.ok(!contracts.validate('report.ai-usage-me-result@2', effortMine).valid, 'effort personal response still fails the closed @2');
assert.ok(!('cost_per_call' in effortMine.totals), 'personal totals keep the v2 measure shape');
function assertPrices(id, key, effort, legacy) {
    const row = effort[key][0];
    const validates = (response, replacement) => contracts.validate(id, { ...response, [key]: [replacement] }).valid;
    const { cost_per_call, ...withoutPrice } = row;
    assert.ok(!validates(effort, withoutPrice), `${id} rejects effort rows missing a price`);
    assert.ok(!validates(effort, { ...row, cost_per_call: null }), `${id} rejects null prices with calls`);
    assert.ok(validates(effort, { ...row, calls: 0, cost_per_call: null }), `${id} accepts null prices at zero calls`);
    assert.ok(!validates(effort, { ...row, calls: 0, cost_per_call: 0 }), `${id} rejects numeric prices at zero calls`);
    assert.ok(!validates(legacy, { ...legacy[key][0], cost_per_call }), `${id} rejects prices on legacy rows`);
}

assertPrices('report.ai-usage-result@2', 'usage', effortOperator, legacyOperator);
const legacyMine = { ...effortMine, group: 'day', rows: [{ key: '2026-10-31', ...measure }] };
assert.ok(contracts.validate('report.ai-usage-me-result@3', legacyMine).valid);
assertPrices('report.ai-usage-me-result@3', 'rows', effortMine, legacyMine);
assert.ok(!contracts.validate('report.ai-usage-result@2', {
    ...legacyOperator, usage: [{ ...legacyOperator.usage[0], group: 'model' }],
}).valid, 'an operator row must match the response group');

const reportApi = require('../generated/openapi/report.json');
const responseSchema = reportApi.paths['/api/v1/ai/usage'].get.responses['2XX'].content['application/json'].schema;
assert.strictEqual(responseSchema.$ref, '#/components/schemas/report.ai-usage-result.v2');

console.log('report-ai-usage-effort ok: effort validates at result@2 / me-result@3, legacy majors unchanged');
