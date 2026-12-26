'use strict';
/**
 * The generated Python client (lib/python.js → generated/python) against a stub OpenVibe.AI that answers only what
 * the contracts allow (each answer is validated first): the runnable example gets an allowed run, a typed refusal
 * (errors.problem@1), and after a lost answer one repeat with the same idempotency key that is replayed, not charged
 * twice. A 502 page, a redirect and an empty success are errors, never an empty answer; an empty or garbled success
 * is an unknown outcome the example repeats once with the same key, then exits 3. The token is never sent to a
 * redirect target or over plain http to another host. Needs python3; prints a skip line without it.
 */
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const contracts = require('..');
const { buildOpenApi, HTTP_RE } = require('../lib/openapi');
const { buildPython } = require('../lib/python');

const ROOT = path.join(__dirname, '..');
const EXAMPLE = path.join(ROOT, 'examples/python/ai_chat.py');
const PKG = path.join(ROOT, 'generated/python');

if (spawnSync('python3', ['--version']).error) {
    console.log('python client: skipped (no python3 on this machine)');
    process.exit(0);
}

function python(args, env) {
    return new Promise((resolve) => {
        const p = spawn('python3', ['-I', '-B', ...args], { env: { PATH: process.env.PATH, ...env } });
        let stdout = '', stderr = '';
        p.stdout.on('data', (d) => { stdout += d; });
        p.stderr.on('data', (d) => { stderr += d; });
        p.on('close', (code) => resolve({ code, stdout, stderr }));
    });
}
const answer = (res, status, body, type = 'application/json', headers = {}) => {
    res.writeHead(status, { 'Content-Type': type, ...headers });
    res.end(typeof body === 'string' ? body : JSON.stringify(body));
};
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

(async () => {
    // The committed client is the generator's output, and it covers every HTTP route of ai.app.run.
    const version = readJson('package.json').version;
    const files = buildPython(buildOpenApi().docs, version);
    for (const [rel, src] of Object.entries(files)) {
        assert.strictEqual(fs.readFileSync(path.join(ROOT, rel), 'utf8'), src, `${rel} is up to date (npm run generate)`);
    }
    const client = files['generated/python/openvibe_contracts/ai.py'];
    for (const route of readJson('manifests/capabilities/ai.app.run.json').implementedBy) {
        const [, method, p] = HTTP_RE.exec(route);
        const path3 = p.replace(/:([A-Za-z_]\w*)/g, '{$1}');
        assert.ok(client.includes(`self._call("${method}", "${path3}"`), `the Python client calls ${route}`);
    }

    const run = readJson('fixtures/ai.run-create-result/valid/run.json').run;
    const denied = { type: 'https://openvibe.network/problems/capability.denied', title: 'Forbidden', status: 403, code: 'capability.denied', detail: 'ai.app.run not granted', request_id: 'req_0123456789ab', error: 'ai.app.run not granted' };
    const charged = new Map();   // idempotency key → run: what the stub "charged"
    const seen = [];
    const stolen = [];
    const thief = http.createServer((req, res) => { stolen.push(req.headers.authorization || ''); answer(res, 200, { run }); });
    await new Promise((r) => thief.listen(0, '127.0.0.1', r));
    // An answer that is not HTTP at all is a lost answer too, never an untyped crash.
    const garbage = net.createServer((c) => c.once('data', () => c.end('SSH-2.0-OpenSSH_9.6\r\n')));
    await new Promise((r) => garbage.listen(0, '127.0.0.1', r));
    const stub = http.createServer((req, res) => {
        let raw = '';
        req.on('data', (d) => { raw += d; });
        req.on('end', () => {
            const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
            const body = raw ? JSON.parse(raw) : null;
            seen.push({ method: req.method, url: req.url, token, key: body && body.idempotency_key });
            const send = (status, doc, ...rest) => {
                const id = status >= 400 ? 'errors.problem@1' : 'ai.run-create-result@1';
                const v = contracts.validate(id, doc);
                assert.ok(v.valid, `the stub answers ${id}: ${JSON.stringify(v.errors)}`);
                answer(res, status, doc, status >= 400 ? 'application/problem+json' : 'application/json', ...rest);
            };
            if (token === 'denied') return send(403, denied);
            if (token === 'busy') return send(429, { ...denied, title: 'Too Many Requests', status: 429, code: 'quota.exceeded' }, { 'Retry-After': '30' });
            if (token === 'legacy') return answer(res, 403, { error: 'not allowed' });   // a service from before errors.problem@1
            if (token === 'html') return answer(res, 502, '<html>Bad Gateway</html>', 'text/html');
            if (token === 'redirect') return answer(res, 302, '', 'text/plain', { Location: `http://127.0.0.1:${thief.address().port}/api/v1/chat` });
            if (token === 'empty') return answer(res, 201, '');
            if (req.method === 'GET') return send(200, { run });
            assert.ok(Array.isArray(body.messages) && body.idempotency_key, 'the example sends messages and an idempotency key');
            if (charged.has(body.idempotency_key)) return send(200, { run: charged.get(body.idempotency_key), replayed: true });
            charged.set(body.idempotency_key, { ...run, input: { messages: body.messages } });
            if (token === 'slow') return setTimeout(() => res.destroy(), 1500);   // done, but the answer is lost
            if (token === 'gateway' && seen.filter((s) => s.key === body.idempotency_key).length === 1) {
                return answer(res, 504, '<html>Gateway Timeout</html>', 'text/html');   // done; the gateway gave up
            }
            if (token === 'garbled' && seen.filter((s) => s.key === body.idempotency_key).length === 1) {
                return answer(res, 201, '{"run":');   // done; a complete answer that is not JSON
            }
            if (token === 'cut') {   // done; the answer is cut off after its status line
                res.writeHead(201, { 'Content-Type': 'application/json', 'Content-Length': '500' });
                return res.write('{"run":', () => res.destroy());
            }
            send(201, { run: charged.get(body.idempotency_key) });
        });
    });
    await new Promise((r) => stub.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${stub.address().port}`;
    const env = (token, extra = {}) => ({ OV_TOKEN: token, OV_AI_URL: url, OV_TIMEOUT: '0.5', ...extra });
    try {
        // An allowed call: the run comes back.
        let r = await python([EXAMPLE, 'hello'], env('allowed'));
        assert.strictEqual(r.code, 0, r.stderr);
        assert.match(r.stdout, new RegExp(`^${run.id} succeeded\\n`));
        assert.deepStrictEqual(seen.at(-1).url, '/api/v1/chat');

        // A typed refusal: the Problem's code and status, exit 2, nothing charged.
        const before = charged.size;
        r = await python([EXAMPLE, 'hello'], env('denied'));
        assert.strictEqual(r.code, 2, r.stdout + r.stderr);
        assert.strictEqual(r.stderr.trim(), 'refused: capability.denied (403): ai.app.run not granted');
        assert.strictEqual(charged.size, before);
        r = await python([EXAMPLE, 'hello'], env('busy'));
        assert.strictEqual(r.code, 2);
        assert.match(r.stderr, /^refused: quota\.exceeded \(429\): .*, try again in 30s$/m);

        // The answer is lost after the run was made: one repeat with the same key is replayed, charged once.
        const n = seen.length;
        r = await python([EXAMPLE, 'hello'], env('slow'));
        assert.strictEqual(r.code, 0, r.stderr);
        assert.match(r.stdout, / succeeded replayed\n/);
        const tries = seen.slice(n);
        assert.strictEqual(tries.length, 2, 'one repeat, no more');
        assert.strictEqual(tries[0].key, tries[1].key, 'the repeat carries the same idempotency key');
        assert.strictEqual([...charged.keys()].filter((k) => k === tries[0].key).length, 1);

        // A gateway's 504 after the run was made, and a 201 cut off mid-body, are not refusals: the same key again is
        // replayed, charged once.
        for (const token of ['gateway', 'cut']) {
            const m = seen.length;
            r = await python([EXAMPLE, 'hello'], env(token, { OV_TIMEOUT: '5' }));
            assert.strictEqual(r.code, 0, `${token}: ${r.stdout}${r.stderr}`);
            assert.match(r.stdout, / succeeded replayed\n/, token);
            const again = seen.slice(m);
            assert.strictEqual(again.length, 2, `${token}: one repeat`);
            assert.strictEqual(again[0].key, again[1].key, `${token}: the repeat carries the same idempotency key`);
        }

        // A 201 whose body is garbled JSON is an unknown outcome, not a crash: the same key again is replayed.
        {
            const m = seen.length;
            r = await python([EXAMPLE, 'hello'], env('garbled', { OV_TIMEOUT: '5' }));
            assert.strictEqual(r.code, 0, `garbled: ${r.stdout}${r.stderr}`);
            assert.match(r.stdout, / succeeded replayed\n/, 'garbled');
            const again = seen.slice(m);
            assert.strictEqual(again.length, 2, 'garbled: one repeat');
            assert.strictEqual(again[0].key, again[1].key, 'garbled: the repeat carries the same idempotency key');
            assert.strictEqual([...charged.keys()].filter((k) => k === again[0].key).length, 1, 'garbled: charged once');
        }
        // A 201 that stays empty: one repeat with the same key, then exit 3 with no traceback.
        {
            const m = seen.length;
            r = await python([EXAMPLE, 'hello'], env('empty', { OV_TIMEOUT: '5' }));
            assert.strictEqual(r.code, 3, `empty: ${r.stdout}${r.stderr}`);
            assert.match(r.stderr, /^no answer: POST \/api\/v1\/chat: 201 without a JSON object\n$/);
            const again = seen.slice(m);
            assert.strictEqual(again.length, 2, 'empty: one repeat, no more');
            assert.strictEqual(again[0].key, again[1].key, 'empty: the repeat carries the same idempotency key');
        }

        // Errors are never read as an empty answer; the token stays with OpenVibe.
        const probe = `
import sys, json
sys.path.insert(0, ${JSON.stringify(PKG)})
from openvibe_contracts import Problem, ContractError, OutcomeUnknown
from openvibe_contracts.ai import AiClient
out = {}
def call(name, token, fn, base=${JSON.stringify(url)}):
    try:
        out[name] = ["ok", fn(AiClient(token=token, base_url=base, timeout=2))]
    except Problem as e:
        out[name] = ["problem", e.status, e.code, e.valid, str(e), isinstance(e, OutcomeUnknown)]
    except ContractError as e:
        out[name] = [type(e).__name__, isinstance(e, OutcomeUnknown)]
    except (OutcomeUnknown, ValueError) as e:
        out[name] = [type(e).__name__]
call("legacy", "legacy", lambda c: c.chat({}))
call("html", "html", lambda c: c.chat({}))
call("redirect", "redirect", lambda c: c.chat({}))
call("empty", "empty", lambda c: c.chat({}))
call("escaped", "allowed", lambda c: c.get_runs("../admin?x=1"))
call("no_id", "allowed", lambda c: c.get_runs(""))
call("garbage", "allowed", lambda c: c.chat({}), "http://127.0.0.1:${garbage.address().port}")
out["timeout"] = AiClient(token="allowed").timeout
try:
    AiClient(token="allowed", base_url="http://ai.example.com")
    out["plain"] = ["ok"]
except ValueError:
    out["plain"] = ["ValueError"]
print(json.dumps(out))
`;
        r = await python(['-c', probe], {});
        assert.strictEqual(r.code, 0, r.stderr);
        const out = JSON.parse(r.stdout);
        assert.deepStrictEqual(out.legacy, ['problem', 403, null, false, 'http (403): not allowed', false], 'an old { error } body is still a refusal');
        assert.deepStrictEqual(out.html, ['problem', 502, null, false, 'http (502): no problem details', true], 'a 502 page is a Problem without a code, and the outcome is unknown');
        assert.deepStrictEqual(out.redirect.slice(0, 4), ['problem', 302, null, false], 'a redirect is not followed');
        assert.deepStrictEqual(out.garbage, ['OutcomeUnknown'], 'a reply that is not HTTP is a lost answer');
        // OpenVibe.AI holds a direct operation up to 60 s (runs.maxWaitMs) and then answers 202 with the run.
        assert.ok(out.timeout > 60, `the default timeout (${out.timeout} s) outlasts the service's hold`);
        assert.deepStrictEqual(stolen, [], 'the token never reached the redirect target');
        assert.deepStrictEqual(out.empty, ['ContractError', true], 'an empty success is an error, and the outcome is unknown');
        assert.strictEqual(out.escaped[0], 'ok');
        assert.ok(seen.some((s) => s.url === '/api/v1/runs/..%2Fadmin%3Fx%3D1'), 'a path parameter is one escaped segment');
        assert.deepStrictEqual(out.no_id, ['ValueError']);
        assert.deepStrictEqual(out.plain, ['ValueError'], 'no token over plain http to another host');
    } finally {
        stub.close();
        thief.close();
        garbage.close();
    }
    console.log('python client: generated from the contracts; allowed call, typed refusal, replayed repeat and errors checked');
})().catch((e) => { console.error(e); process.exit(1); });
