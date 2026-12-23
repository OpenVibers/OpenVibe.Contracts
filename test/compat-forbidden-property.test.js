'use strict';
// scripts/compat.js and a property schema of `false` (the property is forbidden, as ai.creation@1's evidence branches
// rule out each other's fields). An unchanged false property is declared, not removed; turning an allowed property to
// false breaks a producer that sends it; a removed key is still removed, even a false one; allowing a false one only
// widens.
// Runs the real script in a throwaway git repository with a release tag, against the working tree.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ov-compat-'));
const git = (...a) => execFileSync('git', ['-C', tmp, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { stdio: 'ignore' });
const write = (rel, v) => { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), typeof v === 'string' ? v : JSON.stringify(v, null, 2)); };

const schema = (verified, uncertain) => ({
    type: 'object',
    properties: { evidence: { oneOf: [
        { type: 'object', properties: { status: { const: 'verified' }, check: { type: 'string' }, ...verified } },
        { type: 'object', properties: { status: { const: 'uncertain' }, ...uncertain } },
    ] } },
});
try {
    write('scripts/compat.js', fs.readFileSync(path.join(ROOT, 'scripts/compat.js'), 'utf8'));
    write('compatibility/deprecations.json', { deprecations: [] });
    write('compatibility/corrections.json', { corrections: [] });
    write('contracts/catalog.json', { contracts: [{ id: 'x.thing', version: '1.0.0', schema: 'x/thing.v1.json' }] });
    write('contracts/x/thing.v1.json', schema({ note: false }, { note: { type: 'string' }, check: false }));
    git('init', '-q');
    git('add', '-A');
    git('commit', '-q', '-m', 'base');
    git('tag', 'v0.0.1');

    const run = (s) => {
        write('contracts/x/thing.v1.json', s);
        const r = spawnSync(process.execPath, [path.join(tmp, 'scripts/compat.js'), 'v0.0.1'], { encoding: 'utf8' });
        return { status: r.status, out: `${r.stdout}${r.stderr}` };
    };

    let r = run(schema({ note: false }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 0, `an unchanged forbidden property is not a removal: ${r.out}`);
    assert.ok(/no breaking changes/.test(r.out), r.out);

    r = run(schema({ note: false }, { note: false, check: false }));
    assert.strictEqual(r.status, 1, `forbidding an allowed property breaks: ${r.out}`);
    assert.ok(/evidence\|1: property "note" now forbidden/.test(r.out), r.out);

    r = run(schema({ note: false }, { check: false }));
    assert.strictEqual(r.status, 1, `a removed property is still caught: ${r.out}`);
    assert.ok(/evidence\|1: property "note" removed/.test(r.out), r.out);

    r = run(schema({ note: false }, { note: { type: 'string' }, check: { type: 'string' } }));
    assert.strictEqual(r.status, 0, `allowing a forbidden property only widens: ${r.out}`);

    r = run(schema({}, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 1, `a forbidden property whose key is gone is still reported: ${r.out}`);
    assert.ok(/evidence\|0: property "note" removed/.test(r.out), r.out);
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
console.log('compat forbidden property: unchanged or allowed false passes, newly false and removed (even false) are breaking');
