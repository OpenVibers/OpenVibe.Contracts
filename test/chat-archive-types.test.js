'use strict';
// The published type of the archive search request is closed: the generated types must not accept the message
// ref, the person ref or the Live channel name that the schema and the route refuse.
//
// Two cases in one file. The first reads the published declaration and holds it closed - it needs nothing but
// node, so it runs wherever the suite runs. The second asks the TypeScript compiler to refuse the same three
// keys; it runs where the compiler is installed, and where it is not, the first case still holds the outcome.
//   node test/chat-archive-types.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const NL = String.fromCharCode(10);
const ROOT = path.join(__dirname, '..');
const DTS = path.join(ROOT, 'generated', 'typescript', 'index.d.ts');
const REFUSED = ['id', 'name', 'channel'];

function publishedDeclaration() {
    const lines = fs.readFileSync(DTS, 'utf8').split(NL);
    const start = lines.findIndex((l) => /^export (type|interface) ChatArchiveSearchRequest(?![A-Za-z0-9_])/.test(l));
    assert.ok(start !== -1, 'the published types carry the archive search request');
    const end = lines.findIndex((l, i) => i > start && /^};?$/.test(l));
    assert.ok(end !== -1, 'the published declaration ends');
    return { head: lines[start], body: lines.slice(start + 1, end) };
}

// The published declaration is closed: no arbitrary key, and none of the three keys the schema refuses.
const decl = publishedDeclaration();
const published = [decl.head].concat(decl.body).join(NL);
assert.ok(published.indexOf('[k: string]') === -1, 'the published type carries no arbitrary key');
for (const key of REFUSED) {
    const member = decl.body.find((l) => new RegExp('^ {2}' + key + '[?]?:').test(l));
    assert.strictEqual(member, undefined, 'the published type carries no ' + key + ' member');
}

// The compiler has to refuse the same three keys where it is installed.
let ts = null;
try { ts = require('typescript'); } catch { ts = null; }
if (!ts) {
    console.log('chat archive search types: the published type is closed (no typescript compiler here, the compile-time refusal was not run)');
    process.exit(0);
}

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-archive-types-'));
try {
    const fixture = path.join(dir, 'archive-search.ts');
    const from = DTS.split(path.sep).join('/');
    fs.writeFileSync(fixture, [
        'import type { ChatArchiveSearchRequest } from ' + JSON.stringify(from) + ';',
        'declare const req: ChatArchiveSearchRequest;',
        '// @ts-expect-error the search carries no message ref',
        "req.id = 'l1234';",
        '// @ts-expect-error the search carries no person ref',
        "req.name = 'someone';",
        '// @ts-expect-error the search carries no Live channel name',
        "req.channel = 'live-user';",
        "const ok: ChatArchiveSearchRequest = { q: 'hello', scope: 'global' };",
        'void [req, ok];',
    ].join(NL));
    const program = ts.createProgram([fixture], {
        strict: true, noEmit: true, skipLibCheck: true,
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, moduleResolution: ts.ModuleResolutionKind.NodeJs,
    });
    const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, NL));
    assert.deepEqual(diags, [], 'the published type refuses what the schema refuses');
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

console.log('chat archive search types: the published type is closed');
