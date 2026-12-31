'use strict';
// "Stop at $X a day" on a person's own key (change list 14): ai.credential.limit_near@1 is the 80 percent notice AI
// publishes, and ai.me-credential@1 (1.1.0) carries the `limit` the key list (GET /api/v1/me/credentials) shows.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const contracts = require('..');

const ROOT = path.join(__dirname, '..');
let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };
const valid = (ref, value, msg) => { const r = contracts.validate(ref, value); assert.equal(r.valid, true, `${msg}: ${JSON.stringify(r.errors)}`); checks++; };
const invalid = (ref, value, msg) => { assert.equal(contracts.validate(ref, value).valid, false, msg); checks++; };
const entry = (id) => contracts.catalog.find((c) => c.id === id);

const EVENT = 'ai.credential.limit_near';
ok(entry(EVENT) && entry(EVENT).schema === 'events/payloads/ai.credential.limit_near.v1.json' && entry(EVENT).owner === 'ai', `${EVENT} is in the catalog, owned by ai`);
ok(entry('ai.me-credential').version === '1.1.0', 'ai.me-credential goes to 1.1.0 for `limit`');
ok(entry('ai.me-credential-list').version === '1.1.0', 'ai.me-credential-list goes to 1.1.0 with it');
ok(contracts.services.get('ai').eventsProduced.includes(EVENT), 'the AI manifest produces the event');
const manage = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifests/capabilities/ai.me.manage.json'), 'utf8'));
ok(manage.events.includes(EVENT), 'ai.me.manage lists the event beside ai.credential.failed');

for (const [id, ref] of [[EVENT, `${EVENT}@1`], ['ai.me-credential', 'ai.me-credential@1'], ['ai.me-credential-list', 'ai.me-credential-list@1']]) {
    for (const kind of ['valid', 'invalid']) {
        const dir = path.join(ROOT, 'fixtures', id, kind);
        for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
            const r = contracts.validate(ref, JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
            assert.equal(r.valid, kind === 'valid', `${id} ${kind}/${f}: ${JSON.stringify(r.errors)}`);
            checks++;
        }
    }
}

// The payload AI will publish when it marks the day's notice (server/key-day-limit.js noticeOnce).
const payload = { subject: 'usr_01JAB2C3D4E5F6G7H8J9K0MNPQ', provider: 'anthropic', day: '2026-12-24', time_zone: 'Europe/Berlin', usd_per_day: 5, used_usd_today: 4, percent: 80, resets_at: '2026-12-24T23:00:00.000Z' };
valid(`${EVENT}@1`, payload, 'exactly 80 percent is a notice');
invalid(`${EVENT}@1`, { ...payload, percent: 79 }, 'under 80 percent is no notice');
invalid(`${EVENT}@1`, { ...payload, percent: 101 }, 'the share is capped at 100');
invalid(`${EVENT}@1`, { ...payload, percent: 80.5 }, 'the share is a whole percent');
invalid(`${EVENT}@1`, { ...payload, usd_per_day: 0 }, 'no limit, no notice');
invalid(`${EVENT}@1`, { ...payload, usd_per_day: null }, 'a null limit is no notice');
invalid(`${EVENT}@1`, { ...payload, usd_per_day: 1001 }, 'over the $1000 a limit may be');
invalid(`${EVENT}@1`, { ...payload, used_usd_today: -0.01 }, 'use is never negative');
invalid(`${EVENT}@1`, { ...payload, day: '2026-12-24T00:00:00Z' }, 'day is a date, not a time');
invalid(`${EVENT}@1`, { ...payload, time_zone: 'Europe/Berlin; DROP' }, 'time_zone is a zone name');
invalid(`${EVENT}@1`, { ...payload, subject: 'svc_ai' }, 'the subject is a person');
invalid(`${EVENT}@1`, { ...payload, provider: 'link' }, 'only the person\'s provider keys carry a limit');
for (const leak of ['key', 'api_key', 'hint', 'spend_key', 'owner', 'service']) {
    invalid(`${EVENT}@1`, { ...payload, [leak]: 'x' }, `the payload never carries ${leak}`);
}
for (const field of contracts.schema(`${EVENT}@1`).required) {
    const { [field]: _gone, ...rest } = payload;
    invalid(`${EVENT}@1`, rest, `${field} is required`);
}

// A key as the list gives it today: selfView(row) plus `limit: dayLimit.view(row)` (server/credentials.js listSelf).
const key = { provider: 'anthropic', hint: 'a1b2', base_url: null, budget_usd_per_day: 5, status: 'ok', checked_at: '2026-12-24T09:00:00.000Z', last_error: null, models_count: 12, created_at: '2026-12-20T08:59:00.000Z', updated_at: '2026-12-24T09:00:00.000Z' };
const limit = { usd_per_day: 5, used_usd_today: 4.123456, time_zone: 'Europe/Berlin', day: '2026-12-24', resets_at: '2026-12-24T23:00:00.000Z', reached: false, notice: 'You have used 82% of today\'s limit for this key.', unpriced_today: 0 };
valid('ai.me-credential@1', key, 'a key read without `limit` (a save, a test, the 1.0.0 shape) still passes');
valid('ai.me-credential@1', { ...key, limit }, 'a key with its day\'s limit');
valid('ai.me-credential@1', { ...key, budget_usd_per_day: null, limit: { ...limit, usd_per_day: null, notice: null } }, 'a key with no limit still shows today\'s use');
valid('ai.me-credential@1', { ...key, limit: { ...limit, used_usd_today: 5.2, reached: true, notice: 'You have used 100% of today\'s limit for this key.' } }, 'a key at its limit');
invalid('ai.me-credential@1', { ...key, limit: null }, '`limit` is an object when present');
invalid('ai.me-credential@1', { ...key, limit: { ...limit, usd_per_day: 0 } }, 'no limit is null, not 0');
invalid('ai.me-credential@1', { ...key, limit: { ...limit, notice: '' } }, 'an empty notice is null');
invalid('ai.me-credential@1', { ...key, limit: { ...limit, reached: 'no' } }, 'reached is true or false');
invalid('ai.me-credential@1', { ...key, limit: { ...limit, unpriced_today: 1.5 } }, 'unpriced_today counts answers');
invalid('ai.me-credential@1', { ...key, limit: { ...limit, key: 'sk-ant-EXAMPLE' } }, '`limit` never carries the key');
for (const field of contracts.schema('ai.me-credential@1').properties.limit.required) {
    const { [field]: _gone, ...rest } = limit;
    invalid('ai.me-credential@1', { ...key, limit: rest }, `limit.${field} is required`);
}
valid('ai.me-credential-list@1', { credentials: [{ ...key, limit }, { ...key, provider: 'gemini', budget_usd_per_day: null }] }, 'the list holds keys with and without `limit`');

const dts = fs.readFileSync(path.join(ROOT, 'generated/typescript/index.d.ts'), 'utf8');
ok(/AiCredentialLimitNearPayload/.test(dts), 'the generated types carry the event payload');
const bundle = fs.readFileSync(path.join(ROOT, 'generated/json-schema/bundle.json'), 'utf8');
ok(bundle.includes('ai.credential.limit_near.v1.json') && bundle.includes('unpriced_today'), 'the generated bundle carries the event and `limit`');

console.log(`ai-credential-limit-near: ${checks} checks passed`);
