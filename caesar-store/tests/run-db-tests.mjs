// Runs the SQL security suite against a real PostgreSQL instance.
//
// Usage:
//   PGHOST=/tmp/pgdata PGUSER=postgres node tests/run-db-tests.mjs
//
// Optional:
//   PSQL=/path/to/psql              (defaults to `psql` on PATH)
//   TEST_DB=caesar                  database to (re)create for the run
//
// The harness creates a throwaway database, installs the Supabase schema stub
// (tests/sql/00_supabase_stub.sql), applies every migration in order and then
// executes tests/sql/10_security_tests.sql. It exits non-zero if any check fails.

import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const psql = process.env.PSQL || 'psql';
const db = process.env.TEST_DB || 'caesar_ci';

function run(args, { input, database } = {}) {
  const res = spawnSync(psql, args, {
    input,
    encoding: 'utf8',
    env: { ...process.env, ...(database ? { PGDATABASE: database } : {}) },
  });
  return { ok: res.status === 0, out: `${res.stdout || ''}${res.stderr || ''}`, err: res.stderr || '' };
}

function file(path, database) {
  const res = spawnSync(psql, ['-v', 'ON_ERROR_STOP=1', '-q', '-f', path], {
    encoding: 'utf8',
    env: { ...process.env, PGDATABASE: database },
  });
  return { ok: res.status === 0, out: `${res.stdout || ''}${res.stderr || ''}` };
}

function fatal(step, out) {
  console.error(`\n✗ ${step} failed`);
  console.error(out.trim().split('\n').slice(-25).join('\n'));
  process.exit(1);
}

console.log(`Database tests → ${db} (psql: ${psql})\n`);

const admin = 'postgres';
let res = run(['-q', '-c', `drop database if exists ${db}`, '-c', `create database ${db}`], { database: admin });
if (!res.ok) fatal('creating test database', res.out);

const stub = file(join(root, 'tests/sql/00_supabase_stub.sql'), db);
if (!stub.ok) fatal('installing Supabase stub', stub.out);

const migrations = readdirSync(join(root, 'supabase/migrations'))
  .filter((name) => name.endsWith('.sql'))
  .sort();
for (const name of migrations) {
  const applied = file(join(root, 'supabase/migrations', name), db);
  if (!applied.ok) fatal(`migration ${name}`, applied.out);
  console.log(`✓ migration ${name}`);
}

// The account suite depends on the fixtures created by the security suite, so
// both files run against the same database in order.
const suiteFiles = ['10_security_tests.sql', '20_account_tests.sql'];
let output = '';
for (const name of suiteFiles) {
  const suite = spawnSync(psql, ['-q', '-f', join(root, 'tests/sql', name)], {
    encoding: 'utf8',
    env: { ...process.env, PGDATABASE: db },
  });
  output += `${suite.stdout || ''}${suite.stderr || ''}`;
}

const checks = [...output.matchAll(/CHECK (PASS|FAIL) (\S+)/g)].map((m) => ({ ok: m[1] === 'PASS', name: m[2] }));
const details = [...output.matchAll(/check detail: (.+)/g)].map((m) => m[1]);
const sqlErrors = output.split('\n').filter((line) => /^psql:.*ERROR:/.test(line) && !/does not exist, skipping/.test(line));

if (checks.length === 0) {
  console.error('✗ No checks ran\n');
  console.error(output.trim().split('\n').slice(-30).join('\n'));
  process.exit(1);
}

for (const c of checks) console.log(`${c.ok ? '✓' : '✗'} ${c.name}`);
if (details.length) {
  console.log('\nFailures:');
  details.forEach((d) => console.log(`  - ${d}`));
}
if (sqlErrors.length) {
  console.log('\nUnexpected SQL errors:');
  sqlErrors.forEach((e) => console.log(`  - ${e}`));
}

const failed = checks.filter((c) => !c.ok).length;
console.log(`\n${checks.length - failed}/${checks.length} database security checks passed${failed ? '' : ' ✅'}`);

process.exit(failed || sqlErrors.length ? 1 : 0);
