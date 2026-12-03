#!/usr/bin/env node
// Tokens guard (MS-02 S0, T108 DS-01). Fails when:
//   1. packages/ui/src/tokens.css or tokens.generated.ts drifted from packages/ui/tokens/tokens.json;
//   2. a UI source holds a raw colour literal (#rgb, #rrggbb, rgb(), hsl(), oklch() …) instead of a token;
//   3. a UI source or apps/web/index.html uses a Tailwind default-palette class (bg-white, text-slate-700 …);
//   4. a sizing class names a T108 spacing step (max-w-md, w-xs …): with --spacing-<step> defined, Tailwind v4
//      resolves it to the spacing value (16px, 4px …), not a container width — use an explicit length instead.
//   node tools/guards/tokens-guard.mjs [--root <dir>]
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const i = process.argv.indexOf('--root');
const root = i > 0 ? resolve(process.argv[i + 1] ?? '.') : fileURLToPath(new URL('../../', import.meta.url));
const violations = [];

// 1. Drift (runs the generator in --check mode against the same root).
if (existsSync(join(root, 'packages/ui/tokens/tokens.json'))) {
  const build = fileURLToPath(new URL('../../packages/ui/tokens/build.mjs', import.meta.url));
  const r = spawnSync(process.execPath, [build, '--check', '--root', root], { encoding: 'utf8' });
  if (r.status !== 0) violations.push(`token drift: ${(r.stderr || r.stdout).trim()}`);
} else {
  violations.push('packages/ui/tokens/tokens.json is missing');
}

// 2 + 3. Source scan.
const GENERATED = new Set(['packages/ui/src/tokens.css', 'packages/ui/src/tokens.generated.ts']);
const SCAN_DIRS = ['packages/ui/src', 'apps/web/src'];
const EXT = /\.(ts|tsx|css)$/;
const RAW_COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b(?![-\w])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color)\(/;
const SIZE_COLLISION = /(?<![\w-])(?:[\w-]+:)*(?:min-w|max-w|w|min-h|max-h|h|size|basis)-(?:2xs|xs|sm|md|lg|xl|2xl)(?![\w-])/;
const PALETTE = /(?<![\w-])(?:[\w-]+:)*(?:bg|text|border|ring|fill|stroke|from|to|via|outline|decoration|divide|placeholder|accent|caret|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\d+)?(?:\/\d+)?(?![\w-])/;

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

const files = SCAN_DIRS.flatMap((d) => walk(join(root, d))).filter((f) => EXT.test(f));
const html = join(root, 'apps/web/index.html');
for (const file of [...files, ...(existsSync(html) ? [html] : [])]) {
  const rel = relative(root, file).replace(/\\/g, '/');
  if (GENERATED.has(rel)) continue;
  const lines = readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, n) => {
    const code = line.replace(/\/\/.*$|\/\*.*?\*\//g, '');
    const raw = RAW_COLOR.exec(code);
    if (raw && !rel.endsWith('.html')) violations.push(`${rel}:${n + 1}: raw colour "${raw[0]}" — use a semantic token (DS-01)`);
    const pal = PALETTE.exec(code);
    if (pal) violations.push(`${rel}:${n + 1}: Tailwind default-palette class "${pal[0]}" — use a semantic token class (DS-01)`);
    const size = SIZE_COLLISION.exec(code);
    if (size) violations.push(`${rel}:${n + 1}: "${size[0]}" resolves to a spacing token, not a container width — use an explicit length (e.g. max-w-[28rem])`);
  });
}

for (const v of violations) console.error(`TOKENS-GUARD: ${v}`);
if (violations.length) process.exit(1);
console.log(`TOKENS-GUARD: ok (${files.length} UI sources scanned, generated tokens in sync)`);
