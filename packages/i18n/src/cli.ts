import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkGolden, computeLock, type GoldenLock } from './golden.js';

const LOCK = fileURLToPath(new URL('../messages/golden.lock.json', import.meta.url));

if (process.argv[2] === 'approve') {
  writeFileSync(LOCK, `${JSON.stringify(computeLock(), null, 2)}\n`, 'utf8');
  console.log(`approved texts written to ${LOCK} — commit it for review`);
} else {
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as GoldenLock;
  const errors = checkGolden(lock);
  for (const e of errors) console.error(`I18N-GUARD: ${e}`);
  if (errors.length) process.exit(1);
  console.log('I18N-GUARD: ok (ar/en parity, no empty text, every text approved)');
}
