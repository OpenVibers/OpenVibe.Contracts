'use strict';
// The published type of the archive search request is closed: the generated types must not accept the message
// ref, the person ref or the Live channel name that the schema and the route refuse. The case is a compile-time
// one - TypeScript itself has to refuse them - and it is skipped when the compiler is not installed here.
//   node test/chat-archive-types.test.js
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
let ts = null;
try { ts = require('typescript'); } catch { ts = null; }
if (!ts) {
    console.log('chat archive search types: skipped (no typescript compiler here)');
    process.exit(0);
}

const dts = path.join(ROOT, 'generated', 'typescript', 'index.d.ts');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-archive-types-'));
try {
    const fixture = path.join(dir, 'archive-search.ts');
    const from = dts.split(path.sep).join('/');
    fs.writeFileSync(fixture, [
        `import type { ChatArchiveSearchRequest } from '${from}';`,
        'declare const req: ChatArchiveSearchRequest;',
        '// @ts-expect-error the search carries no message ref',
        "req.id = 'l1234';",
        '// @ts-expect-error the search carries no person ref',
        "req.name = 'someone';",
        '// @ts-expect-error the search carries no Live channel name',
        "req.channel = 'live-user';",
        "const ok: ChatArchiveSearchRequest = { q: 'hello', scope: 'global' };",
        'void [req, ok];',
    ].join('\n'));
    const program = ts.createProgram([fixture], {
        strict: true, noEmit: true, skipLibCheck: true,
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, moduleResolution: ts.ModuleResolutionKind.NodeJs,
    });
    const diags = ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
    assert.deepEqual(diags, [], 'the published type refuses what the schema refuses');
} finally {
    fs.rmSync(dir, { recursive: true, force: true });
}

console.log('chat archive search types: the published type is closed');
