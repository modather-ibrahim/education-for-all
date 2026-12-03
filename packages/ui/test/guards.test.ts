// @vitest-environment node
// MS-02 S0 — token CLIs run as real processes (contract §A.4).
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const tokensJson = join(repoRoot, 'packages/ui/tokens/tokens.json');
const generatedCss = join(repoRoot, 'packages/ui/src/tokens.css');
const generatedTs = join(repoRoot, 'packages/ui/src/tokens.generated.ts');

const tmpRoots: string[] = [];
const makeTmp = (prefix: string): string => {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of tmpRoots) rmSync(dir, { recursive: true, force: true });
});

function runNode(args: readonly string[]): { status: number | null; output: string } {
  const r = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8', timeout: 60_000 });
  return { status: r.status, output: `${r.stdout ?? ''}\n${r.stderr ?? ''}` };
}

function writeTree(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, rel);
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
  }
}

/**
 * A minimal clean tree. The token sources and generated outputs are copied from the repo so the
 * guard's drift check (if it runs against --root) sees a consistent, non-drifted state.
 */
function cleanFixture(prefix: string): string {
  const root = makeTmp(prefix);
  const tokensDir = join(repoRoot, 'packages/ui/tokens');
  if (existsSync(tokensDir)) cpSync(tokensDir, join(root, 'packages/ui/tokens'), { recursive: true });
  for (const f of [generatedCss, generatedTs]) {
    if (existsSync(f)) cpSync(f, join(root, 'packages/ui/src', f.endsWith('.css') ? 'tokens.css' : 'tokens.generated.ts'));
  }
  writeTree(root, {
    'apps/web/index.html':
      '<!doctype html>\n<html lang="ar" dir="rtl">\n  <head><meta charset="UTF-8" /><title>fixture</title></head>\n  <body class="bg-bg-canvas text-text-primary">\n    <div id="root"></div>\n  </body>\n</html>\n',
    'apps/web/src/x.tsx':
      'export const X = () => (\n  <div className="bg-bg-surface text-text-primary border-border-strong ps-4 pe-2">\n    <a href="#main">skip</a>\n  </div>\n);\n',
    'apps/web/src/y.css': '.y { color: var(--color-text-primary); padding-inline-start: var(--spacing-sm); }\n',
    'packages/ui/src/z.tsx': 'export const Z = () => <span className="text-text-muted bg-ai-bg">z</span>;\n',
  });
  return root;
}

describe('contrast-guard CLI', { timeout: 30_000 }, () => {
  it('exits 0 on the real tokens and pairs', () => {
    const r = runNode(['tools/guards/contrast-guard.mjs']);
    expect(r.status, r.output).toBe(0);
  });

  it('exits 1 with --tokens pointing at a copy with a failing muted text colour', () => {
    const dir = makeTmp('pc-contrast-');
    const t = JSON.parse(readFileSync(tokensJson, 'utf8')) as {
      primitive: Record<string, string>;
      color: Record<string, { light: string; dark: string }>;
    };
    t.primitive['testfail.500'] = '#8A9098';
    const muted = t.color['color.text.muted'];
    if (muted) muted.light = 'testfail.500';
    const file = join(dir, 'tokens.json');
    writeFileSync(file, JSON.stringify(t, null, 2), 'utf8');
    const r = runNode(['tools/guards/contrast-guard.mjs', '--tokens', file]);
    expect(r.status, r.output).toBe(1);
    expect(r.output).toContain('color.text.muted');
  });

  it('exits 1 with --pairs naming an unknown token', () => {
    const dir = makeTmp('pc-pairs-');
    const pairs = JSON.parse(readFileSync(join(repoRoot, 'packages/ui/tokens/contrast-pairs.json'), 'utf8')) as {
      pairs: Array<Record<string, unknown>>;
    };
    pairs.pairs.push({ id: 'test-unknown', fg: 'color.text.nonexistent', bg: ['color.bg.canvas'], min: 4.5 });
    const file = join(dir, 'pairs.json');
    writeFileSync(file, JSON.stringify(pairs), 'utf8');
    const r = runNode(['tools/guards/contrast-guard.mjs', '--pairs', file]);
    expect(r.status, r.output).toBe(1);
  });
});

describe('tokens build --check', { timeout: 30_000 }, () => {
  it('exits 0 on the committed state and writes nothing', () => {
    const before = [readFileSync(generatedCss, 'utf8'), readFileSync(generatedTs, 'utf8')];
    const r = runNode(['packages/ui/tokens/build.mjs', '--check']);
    expect(r.status, r.output).toBe(0);
    expect([readFileSync(generatedCss, 'utf8'), readFileSync(generatedTs, 'utf8')]).toEqual(before);
  });
});

describe('tokens-guard CLI', { timeout: 30_000 }, () => {
  it('exits 0 on the real repository (no raw colours, no default-palette classes, no drift)', () => {
    const r = runNode(['tools/guards/tokens-guard.mjs']);
    expect(r.status, r.output).toBe(0);
  });

  it('exits 0 on a clean fixture tree', () => {
    const root = cleanFixture('pc-tokens-clean-');
    const r = runNode(['tools/guards/tokens-guard.mjs', '--root', root]);
    expect(r.status, r.output).toBe(0);
  });

  const dirty: ReadonlyArray<readonly [string, string, string]> = [
    ['Tailwind default palette class (bg-white)', 'apps/web/src/x.tsx', 'export const X = () => <div className="bg-white p-4">x</div>;\n'],
    ['raw hex in an inline style', 'apps/web/src/x.tsx', "export const X = () => <div style={{ color: '#123456' }}>x</div>;\n"],
    ['short raw hex', 'packages/ui/src/z.tsx', "export const Z = () => <i style={{ background: '#abc' }} />;\n"],
    ['rgb() in a stylesheet', 'packages/ui/src/z.css', '.z { color: rgb(10 20 30); }\n'],
    ['oklch() in a stylesheet', 'apps/web/src/y.css', '.y { color: oklch(0.6 0.1 200); }\n'],
    ['palette class with a step (text-slate-700)', 'packages/ui/src/z.tsx', 'export const Z = () => <span className="text-slate-700">z</span>;\n'],
    ['palette class in apps/web/index.html', 'apps/web/index.html', '<!doctype html>\n<html lang="ar" dir="rtl"><body class="bg-slate-50"><div id="root"></div></body></html>\n'],
  ];

  it.each(dirty)('exits 1 for %s', (_label, rel, content) => {
    const root = cleanFixture('pc-tokens-dirty-');
    writeTree(root, { [rel]: content });
    const r = runNode(['tools/guards/tokens-guard.mjs', '--root', root]);
    expect(r.status, r.output).toBe(1);
    expect(r.output).toContain(rel.split('/').pop() ?? rel);
  });

  it('ignores the generated tokens.css / tokens.generated.ts (they legitimately hold hex values)', () => {
    const root = cleanFixture('pc-tokens-generated-');
    writeTree(root, {
      'packages/ui/src/tokens.css': existsSync(generatedCss) ? readFileSync(generatedCss, 'utf8') : ':root { --prim-test-1: #123456; }\n',
    });
    const r = runNode(['tools/guards/tokens-guard.mjs', '--root', root]);
    expect(r.status, r.output).toBe(0);
  });
});
