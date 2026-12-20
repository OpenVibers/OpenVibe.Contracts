'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const dts = fs.readFileSync(path.join(__dirname, '../generated/typescript/index.d.ts'), 'utf8');
const action = dts.match(/\/\*\* link\.desk-action@1\.0\.0[^\n]*\n([\s\S]*?)(?=\n\/\*\* link\.desk-receipt@)/)?.[1];
assert.ok(action, 'the package exports a descriptor for the desk action');
assert.equal([...dts.matchAll(/^export (?:interface|type) DeskTarget\b/gm)].length, 1, 'exactly one published DeskTarget');
assert.doesNotMatch(action, /\bDeskTarget\d+\b/, 'cross-file references never get undeclared numbered aliases');
const targetFields = [...action.matchAll(/^ +(?:target|to)\??: ([^;]+);$/gm)].map(m => m[1]);
assert.ok(targetFields.length >= 5, 'targets still appear on actions, drag destinations, expectations and frames');
assert.deepEqual([...new Set(targetFields)], ['DeskTarget']);
assert.match(action, /frames\?: \{\s*at_ms: number;[\s\S]*?step: \{[\s\S]*?\btarget: DeskTarget;/, 'timeline frame targets retain the same exported type');
assert.match(action, /expect\?:[\s\S]*?check:[\s\S]*?target\?: DeskTarget;/, 'postcondition checks retain the same exported type');
console.log('Desk target declaration: all action and frame references use DeskTarget');
