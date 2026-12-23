'use strict';
// Strip dedupe (plan 326): the opt-in dedupe query flag and the skipped_ms list of the strip result,
// additive on media.frames-strip-query@1 and media.frames-strip-result@1 (1.1.0).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const c = require('..');

const ROOT = path.join(__dirname, '..');
const read = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const query = (v) => c.validate('media.frames-strip-query@1', v).valid;
const result = (v) => c.validate('media.frames-strip-result@1', v).valid;

for (const id of ['media.frames-strip-query', 'media.frames-strip-result']) {
    assert.equal(c.catalog.find((e) => e.id === id).version, '1.1.0', `${id} carries the additive dedupe version`);
}

assert.ok(query(read('fixtures/media.frames-strip-query/valid/example.json')), 'a query without dedupe stays valid');
assert.ok(query(read('fixtures/media.frames-strip-query/valid/dedupe.json')));
assert.ok(query({ from_ms: 0, to_ms: 1000, dedupe: false }));
assert.ok(!query(read('fixtures/media.frames-strip-query/invalid/dedupe-not-boolean.json')), 'dedupe is a boolean');

const skipped = read('fixtures/media.frames-strip-result/valid/dedupe-skipped.json');
assert.ok(result(skipped), 'a ready strip with skipped times validates');
assert.ok(result(read('fixtures/media.frames-strip-result/valid/example.json')), 'a strip without skipped_ms stays valid');
assert.ok(result({ ...skipped, skipped_ms: [] }), 'an empty skipped list is valid');
assert.ok(!result(read('fixtures/media.frames-strip-result/invalid/skipped-not-times.json')), 'skipped times are unique nonnegative integers');
assert.ok(!result({ ...skipped, skipped_ms: [1.5] }), 'a fractional time is refused');
assert.ok(!result({ ...skipped, skipped_ms: Array.from({ length: 61 }, (_, i) => i * 1000) }), 'at most 60 skipped times');
assert.ok(!result({ ...skipped, skipped: [5000] }), 'no other new field');
// A skipped time is covered by a kept frame, so only a ready strip (which kept one) may list any.
for (const frames of [{ status: 'pending' }, { status: 'unavailable' }]) {
    assert.ok(!result({ ...skipped, frames, skipped_ms: [5000] }), `a ${frames.status} strip skips no time`);
    assert.ok(result({ ...skipped, frames, skipped_ms: [] }), `a ${frames.status} strip may carry an empty skipped list`);
    const { skipped_ms: _omit, ...plain } = skipped;
    assert.ok(result({ ...plain, frames }), `a ${frames.status} strip without skipped_ms stays valid`);
}

const bundle = read('generated/json-schema/bundle.json');
assert.equal(bundle.contracts['media.frames-strip-query'].schema.properties.dedupe.type, 'boolean', 'generated JSON Schema carries dedupe');
assert.equal(bundle.contracts['media.frames-strip-result'].schema.properties.skipped_ms.type, 'array', 'generated JSON Schema carries skipped_ms');
const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
assert.ok(/dedupe\?: boolean/.test(dts) && /skipped_ms\?: number\[\]/.test(dts), 'generated types carry dedupe and skipped_ms');

console.log('media frames strip dedupe: all checks passed');
