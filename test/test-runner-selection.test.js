'use strict';
// The suite's own selector (test/run.js, test/selection.js): a named file runs alone, the default run runs every
// sub-test, and a selector that matches nothing fails instead of quietly doing nothing.
//   node test/test-runner-selection.test.js
const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const { selectorsFrom, unmatched } = require('./selection');

const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, 'run.js'), ...args],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// The default mode: the node binary and the suite's own path are not selectors.
assert.deepEqual(selectorsFrom(['/usr/bin/node', '/repo/test/run.js']), [], 'the default run selects nothing');
assert.deepEqual(selectorsFrom(['/usr/bin/node', '/repo/test/run.js', '--strict']), [], 'a flag is not a selector');
// The named mode: the words the user typed.
assert.deepEqual(selectorsFrom(['/usr/bin/node', '/repo/test/run.js', 'chat-archive-contracts']),
    ['chat-archive-contracts'], 'a named file selects itself');
assert.deepEqual(selectorsFrom(['/usr/bin/node', '/repo/test/run.js', 'test/chat-archive-contracts.test.js']),
    ['chat-archive-contracts.test.js'], 'a path selects the file it names');
// A selector that matched nothing is reported, not ignored.
assert.deepEqual(unmatched(['chat-archive-contracts'], ['chat-archive-contracts.test.js']), [],
    'a selector that ran is not unmatched');
assert.deepEqual(unmatched(['nope'], ['chat-archive-contracts.test.js']), ['nope'],
    'a selector that matched nothing is reported');

// The runner itself: a named file runs alone and the other sub-tests do not.
const named = run('chat-archive-contracts');
assert.strictEqual(named.status, 0, `a named run passes: ${named.stderr}`);
assert.ok(named.stdout.includes('chat.archive-search-request@1: the search words, the relay scope'),
    'the named file ran');
assert.ok(!named.stdout.includes('money reasons'), 'and the other sub-tests did not');
// A selector that matches nothing fails instead of passing quietly.
const missing = run('no-such-test-file');
assert.notStrictEqual(missing.status, 0, 'a selector that matches nothing fails');
assert.ok(/no test file matches/i.test(`${missing.stdout}${missing.stderr}`), 'and says why');

console.log('test runner selection: the default run runs every sub-test, a named file runs alone, an unmatched selector fails');
