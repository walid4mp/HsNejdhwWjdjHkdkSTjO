'use strict';
// Runs every test/*.test.js with Node's built-in runner.
// (`node --test test/` means different things on Node 20 and Node 22, so the files are listed explicitly.)
//   node scripts/run-tests.js            # everything
//   node scripts/run-tests.js auth files # only files whose name contains one of the words
const fs = require('fs'), path = require('path'), { spawnSync } = require('child_process');
const dir = path.join(__dirname, '..', 'test');
const only = process.argv.slice(2);
const files = fs.readdirSync(dir).filter(f => f.endsWith('.test.js') && (!only.length || only.some(o => f.includes(o)))).sort().map(f => path.join(dir, f));
if (!files.length) { console.error('no test files found in ' + dir); process.exit(1); }
const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
