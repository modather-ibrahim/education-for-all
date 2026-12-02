#!/usr/bin/env node
/* global window -- code inside page.evaluate() runs in the browser */
// Diagram guard (C-05, MS-00 §5): every ```mermaid block in specs/ and docs/ must parse AND render.
// Mermaid runs inside headless Chromium from the installed package (no network).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const roots = process.argv.slice(2).length ? process.argv.slice(2) : ['specs', 'docs'];

function* markdown(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* markdown(p);
    else if (p.endsWith('.md')) yield p;
  }
}

const blocks = [];
for (const root of roots) {
  for (const file of markdown(root)) {
    const text = readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
    for (const m of text.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
      blocks.push({ file, line: text.slice(0, m.index).split('\n').length, code: m[1] });
    }
  }
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.route('**/*', (r) => (r.request().url().startsWith('data:') || r.request().url() === 'about:blank' ? r.continue() : r.abort()));
await page.setContent('<!doctype html><html><body></body></html>');
await page.addScriptTag({ path: require.resolve('mermaid/dist/mermaid.min.js') });
await page.evaluate(() => window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' }));

const failures = [];
for (const [i, b] of blocks.entries()) {
  const error = await page.evaluate(async ({ code, id }) => {
    try {
      await window.mermaid.parse(code);
      await window.mermaid.render(id, code);
      return null;
    } catch (e) {
      return String(e?.message ?? e).split('\n').slice(0, 3).join(' ');
    }
  }, { code: b.code, id: `d${i}` });
  if (error) failures.push(`${b.file}:${b.line} ${error}`);
}
await browser.close();

for (const f of failures) console.error(`MERMAID-GUARD: ${f}`);
if (failures.length) process.exit(1);
console.log(`MERMAID-GUARD: ok (${blocks.length} diagrams parsed and rendered)`);
