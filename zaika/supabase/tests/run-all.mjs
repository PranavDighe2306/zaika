// Runs every *.test.mjs against the migrations, then the server tests. Usage: npm i && npm test   (from supabase/tests)
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
let failed = 0;
const run = (label, cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  const out = (r.stdout + r.stderr).trim().split('\n');
  const summary = out.filter((l) => /passed|failed|# (pass|fail)/i.test(l)).slice(-3).join(' | ') || out.slice(-1)[0];
  console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${label}  ${summary}`);
  if (r.status !== 0) { failed++; console.log(out.slice(-15).join('\n')); }
};
for (const f of readdirSync('.').filter((f) => f.endsWith('.test.mjs')).sort()) run(f, 'node', [f, '../..'], '.');
run('server payments', 'npm', ['test', '--silent'], '../../server');
process.exit(failed ? 1 : 0);
