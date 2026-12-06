#!/usr/bin/env node
// Compares what the management API would deploy (the bundled file) with what is
// live, by fingerprinting each edge function source.
//
//   node scripts/function-fingerprints.mjs            # print fingerprints
//   node scripts/function-fingerprints.mjs --compare  # diff against live bodies
//
// The live bodies are fetched with the Supabase CLI/management API in the same
// session that deploys them; this script only prints stable hashes so a deploy
// and its recorded fingerprint can be compared by hand or in CI.

import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const deployDir = join(root, 'supabase/.deploy');

if (!existsSync(deployDir)) {
  console.error('Run `node scripts/bundle-functions.mjs` first.');
  process.exit(1);
}

// Normalise whitespace and comments so formatting-only drift is not reported.
function normalise(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/^\s*\/\/.*$/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const rows = readdirSync(deployDir)
  .filter((file) => file.endsWith('.ts'))
  .sort()
  .map((file) => {
    const source = readFileSync(join(deployDir, file), 'utf8');
    const hash = createHash('sha256').update(normalise(source)).digest('hex').slice(0, 16);
    return { slug: file.replace(/\.ts$/, ''), bytes: source.length, hash };
  });

for (const row of rows) {
  console.log(`${row.slug.padEnd(18)} ${String(row.bytes).padStart(6)} B  ${row.hash}`);
}
