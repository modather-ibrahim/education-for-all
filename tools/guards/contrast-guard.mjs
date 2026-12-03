#!/usr/bin/env node
// Contrast guard (MS-02 S0, T108 §2.3/§10, WCAG 1.4.3 / 1.4.11). Recomputes every semantic colour pair in
// BOTH themes from packages/ui/tokens and fails the pipeline on any pair below its minimum, any non-decorative
// semantic colour without a pair, any pair naming an unknown token, or any break in the token layers.
//   node tools/guards/contrast-guard.mjs [--tokens <tokens.json>] [--pairs <contrast-pairs.json>]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkContrast, validateTokens } from '../../packages/ui/tokens/lib.mjs';

const arg = (flag, fallback) => {
  const i = process.argv.indexOf(flag);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const tokensFile = arg('--tokens', fileURLToPath(new URL('../../packages/ui/tokens/tokens.json', import.meta.url)));
const pairsFile = arg('--pairs', fileURLToPath(new URL('../../packages/ui/tokens/contrast-pairs.json', import.meta.url)));

let tokens;
let pairs;
try {
  tokens = JSON.parse(readFileSync(tokensFile, 'utf8'));
  pairs = JSON.parse(readFileSync(pairsFile, 'utf8'));
} catch (error) {
  console.error(`CONTRAST-GUARD: cannot read tokens/pairs: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

const structural = validateTokens(tokens);
const report = checkContrast(tokens, pairs);
const failures = [...structural, ...report.errors];

const lowest = new Map();
for (const r of report.results) {
  const key = `${r.id} (${r.theme})`;
  const prev = lowest.get(key);
  if (!prev || r.ratio < prev.ratio) lowest.set(key, r);
}
for (const [key, r] of lowest) {
  console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${key.padEnd(34)} min ${r.ratio.toFixed(2).padStart(5)} / ${r.min}  (${r.fg} on ${r.bg})`);
}
for (const f of failures) console.error(`CONTRAST-GUARD: ${f}`);
if (failures.length) process.exit(1);
console.log(`CONTRAST-GUARD: ok (${report.results.length} computed pairs across light and dark)`);
