'use strict';
// scripts/compat.js compares each contract with its file at the previous release tag. A property schema may be
// the boolean false (ai.creation@1's evidence forbids `note` on a verified proof): an unchanged false is no
// change, while turning an allowed property into false, or dropping any declared key, still breaks. The gate runs here in a
// throwaway git repository holding one contract, released as a tag and then edited in the next commit.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const SCRIPT = path.join(__dirname, '..', 'scripts', 'compat.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ovc-compat-'));
const git = (...a) => execFileSync('git', ['-C', tmp, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...a], { stdio: 'ignore' });
const write = (rel, body) => {
    fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
    fs.writeFileSync(path.join(tmp, rel), typeof body === 'string' ? body : JSON.stringify(body, null, 2));
};
const schema = (verified, uncertain) => ({
    type: 'object',
    properties: { evidence: { oneOf: [
        { type: 'object', additionalProperties: false, properties: { status: { const: 'verified' }, ...verified } },
        { type: 'object', additionalProperties: false, properties: { status: { const: 'uncertain' }, ...uncertain } },
    ] } },
});
const released = schema({ check: { type: 'string' }, note: false }, { note: { type: 'string' }, check: false });

let n = 0;
function gate(next) {
    write('contracts/x/thing.v1.json', next);
    write('contracts/x/touch.txt', String(++n));   // a commit even when the schema is unchanged
    git('add', '-A');
    git('commit', '-q', '-m', `edit ${n}`);
    const r = spawnSync(process.execPath, [path.join(tmp, 'scripts', 'compat.js')], { encoding: 'utf8' });
    git('reset', '-q', '--hard', 'HEAD^');           // back to the release, so each case is one commit past the tag
    return r;
}

try {
    git('init', '-q');
    fs.mkdirSync(path.join(tmp, 'scripts'));
    fs.copyFileSync(SCRIPT, path.join(tmp, 'scripts', 'compat.js'));
    write('compatibility/deprecations.json', { deprecations: [] });
    write('compatibility/corrections.json', { corrections: [] });
    write('contracts/catalog.json', { contracts: [{ id: 'x.thing', version: '1.0.0', schema: 'x/thing.v1.json' }] });
    write('contracts/x/thing.v1.json', released);
    git('add', '-A');
    git('commit', '-q', '-m', 'release');
    git('tag', 'v0.1.0');

    let r = gate(released);
    assert.strictEqual(r.status, 0, `an unchanged contract with false property schemas passes: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, /compat vs v0\.1\.0: no breaking changes/);

    r = gate(schema({ check: { type: 'string' }, note: false, checked_at: { type: 'string' } }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 0, `an added property beside a false one passes: ${r.stderr}`);

    // main's rule (test/compat-false-property.test.js): a false key that goes away is still reported removed.
    r = gate(schema({ check: { type: 'string' } }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 1, 'dropping a false entry is reported');
    assert.match(r.stderr, /x\.thing \.evidence\|0: property "note" removed/);

    r = gate(schema({ check: false, note: false }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 1, 'forbidding an allowed property fails');
    assert.match(r.stderr, /x\.thing \.evidence\|0: property "check" now forbidden/);

    r = gate(schema({ note: false }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 1, 'removing an allowed property still fails');
    assert.match(r.stderr, /x\.thing \.evidence\|0: property "check" removed/);

    r = gate(schema({ check: { type: 'number' }, note: false }, { note: { type: 'string' }, check: false }));
    assert.strictEqual(r.status, 1, 'changing a property type still fails');
    assert.match(r.stderr, /x\.thing \.evidence\|0\.check: type "string" -> "number"/);

    console.log('compat-gate: false property schemas are compared, not reported removed');
} finally {
    fs.rmSync(tmp, { recursive: true, force: true });
}
