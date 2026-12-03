#!/usr/bin/env node
// Generates packages/ui/src/tokens.css and tokens.generated.ts from tokens.json (T108 §2).
//   node packages/ui/tokens/build.mjs            write both files
//   node packages/ui/tokens/build.mjs --check    write nothing; exit 1 if either file drifted
//   --root <dir>                                 repository root to operate on (default: this repo)
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateCss, generateTs, validateTokens } from './lib.mjs';

const args = process.argv.slice(2);
const rootIdx = args.indexOf('--root');
const root = rootIdx >= 0 ? resolve(args[rootIdx + 1] ?? '.') : fileURLToPath(new URL('../../../', import.meta.url));
const check = args.includes('--check');

const tokensPath = join(root, 'packages/ui/tokens/tokens.json');
const tokens = JSON.parse(readFileSync(tokensPath, 'utf8'));
const errors = validateTokens(tokens);
if (errors.length) {
  for (const e of errors) console.error(`TOKENS: ${e}`);
  process.exit(1);
}

const outputs = [
  [join(root, 'packages/ui/src/tokens.css'), generateCss(tokens)],
  [join(root, 'packages/ui/src/tokens.generated.ts'), generateTs(tokens)],
];

let drift = 0;
for (const [file, content] of outputs) {
  const current = existsSync(file) ? readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : null;
  if (check) {
    if (current !== content) {
      console.error(`TOKENS: ${file} is out of date — run \`node packages/ui/tokens/build.mjs\``);
      drift++;
    }
  } else if (current !== content) {
    writeFileSync(file, content, 'utf8');
    console.log(`TOKENS: wrote ${file}`);
  }
}
if (drift) process.exit(1);
console.log(check ? 'TOKENS: generated files are up to date' : 'TOKENS: done');
