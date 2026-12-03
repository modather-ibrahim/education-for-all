// @vitest-environment node
// MS-02 S0 — T108 token library. Expected values are transcribed independently from
// specs/11-UI-UX/T108-Arabic-First-Design-System.md §2.2–§2.7 and §3.2 (not from the implementation).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkContrast,
  contrastRatio,
  generateCss,
  generateTs,
  relativeLuminance,
  resolveColors,
  validateTokens,
} from '../tokens/lib.mjs';

type Tokens = Parameters<typeof validateTokens>[0];
type PairsDoc = Parameters<typeof checkContrast>[1];

/** Loose, mutable view of tokens.json used only to build broken copies. */
interface MutableTokens {
  primitive: Record<string, string>;
  color: Record<string, { light?: string; dark?: string; decorative?: boolean }>;
  component: Record<string, string>;
  space: Record<string, { comfortable: number; compact: number }>;
  size: Record<string, { comfortable: number; compact: number }>;
  radius: Record<string, number>;
  elevation: Record<string, { light: string; dark: string }>;
  motion: Record<string, { duration: number; easing: string; reduced: number }>;
  breakpoint: Record<string, number>;
  type: Record<string, { size: number; lineHeight: { ar: number; en: number }; weight: number }>;
  font: Record<string, string>;
}
interface MutablePairs {
  pairs: Array<{ id: string; fg: string; bg: string[]; min: number; ref?: string }>;
}

const tokensPath = fileURLToPath(new URL('../tokens/tokens.json', import.meta.url));
const pairsPath = fileURLToPath(new URL('../tokens/contrast-pairs.json', import.meta.url));
const loadTokens = (): Tokens => JSON.parse(readFileSync(tokensPath, 'utf8')) as Tokens;
const loadPairs = (): PairsDoc => JSON.parse(readFileSync(pairsPath, 'utf8')) as PairsDoc;
const mutable = (t: Tokens): MutableTokens => t as unknown as MutableTokens;
const mutablePairs = (p: PairsDoc): MutablePairs => p as unknown as MutablePairs;

// ---------------------------------------------------------------- T108 §2.2 (light, dark)
const SPEC_COLORS: Record<string, readonly [string, string]> = {
  'color.bg.canvas': ['#FAF8F4', '#111315'],
  'color.bg.surface': ['#FFFFFF', '#1A1D20'],
  'color.bg.sunken': ['#F1EEE7', '#22262A'],
  'color.border.subtle': ['#D9D3C7', '#343A40'],
  'color.border.strong': ['#7D848C', '#7A818A'],
  'color.text.primary': ['#1D2023', '#ECEDEE'],
  'color.text.secondary': ['#4A5058', '#B9BEC4'],
  'color.text.muted': ['#646B73', '#959BA2'],
  'color.action.primary': ['#0B5E61', '#5CC3C2'],
  'color.status.success': ['#1B6E43', '#5DC98D'],
  'color.status.warning': ['#7A4F00', '#F0B54A'],
  'color.status.danger': ['#A9221B', '#FF8B82'],
  'color.status.info': ['#1C559A', '#8DB8FF'],
  'color.ai': ['#5143B8', '#AFA4FF'],
  'color.status.warning.bg': ['#FFF3D6', '#3A2E12'],
  'color.status.danger.bg': ['#FCE9E7', '#3D1E1C'],
  'color.ai.bg': ['#EFEDFB', '#26223F'],
  'color.focus.ring': ['#0B5E61', '#5CC3C2'],
  // kin.* (§2.2 second table)
  'color.kin.teal': ['#11807F', '#4FC2C0'],
  'color.kin.coral': ['#C24A34', '#FF8D78'],
  'color.kin.indigo': ['#4650BE', '#9AA2FF'],
  'color.kin.amber': ['#9A6412', '#F2B35C'],
  'color.kin.green': ['#2B7F40', '#6FD38A'],
  'color.kin.rose': ['#B33A70', '#F68DBC'],
  'color.kin.slate': ['#556677', '#A9B7C6'],
  'color.kin.olive': ['#6C711A', '#C9CE6A'],
};
// Documented implementation additions (contract §A.1; §2.3 rows "نص على لون الفعل" / "رمز أبيض/داكن", §2.5).
const ADDITIONS: Record<string, readonly [string, string]> = {
  'color.action.on': ['#FFFFFF', '#111315'],
  'color.kin.on': ['#FFFFFF', '#111315'],
  'color.action.primary.hover': ['#084A4D', '#7FD3D2'],
  'color.bg.raised': ['#FFFFFF', '#2A2E33'],
};
const ALL_COLORS = { ...SPEC_COLORS, ...ADDITIONS };
const KIN = ['teal', 'coral', 'indigo', 'amber', 'green', 'rose', 'slate', 'olive'].map((k) => `color.kin.${k}`);
const BGS3 = ['color.bg.canvas', 'color.bg.surface', 'color.bg.sunken'];

// ---------------------------------------------------------------- T108 §2.3 rows
interface SpecRow {
  readonly row: string;
  readonly fgs: readonly string[];
  readonly bgs: readonly string[];
  readonly min: number;
  readonly light: number;
  readonly dark: number;
}
const SPEC_ROWS: readonly SpecRow[] = [
  { row: 'النص الأساسي', fgs: ['color.text.primary'], bgs: BGS3, min: 4.5, light: 14.12, dark: 12.99 },
  { row: 'النص الثانوي', fgs: ['color.text.secondary'], bgs: BGS3, min: 4.5, light: 7.03, dark: 8.14 },
  { row: 'النص الخافت', fgs: ['color.text.muted'], bgs: BGS3, min: 4.5, light: 4.66, dark: 5.43 },
  { row: 'لون الفعل نصاً', fgs: ['color.action.primary'], bgs: BGS3, min: 4.5, light: 6.5, dark: 7.28 },
  { row: 'النجاح', fgs: ['color.status.success'], bgs: BGS3, min: 4.5, light: 5.4, dark: 7.4 },
  // light 6.15 = minimum on the three backgrounds (6.46 on its own bg); dark 7.23 = on its own bg.
  { row: 'التنبيه', fgs: ['color.status.warning'], bgs: [...BGS3, 'color.status.warning.bg'], min: 4.5, light: 6.15, dark: 7.23 },
  // §2.3 states the figure on its own bg; error text also sits on page surfaces (CMP-03), which are higher.
  { row: 'الخطأ', fgs: ['color.status.danger'], bgs: [...BGS3, 'color.status.danger.bg'], min: 4.5, light: 6.12, dark: 6.62 },
  { row: 'المعلومة', fgs: ['color.status.info'], bgs: BGS3, min: 4.5, light: 6.44, dark: 7.57 },
  { row: 'الذكاء', fgs: ['color.ai'], bgs: [...BGS3, 'color.ai.bg'], min: 4.5, light: 6.37, dark: 6.92 },
  { row: 'حد العنصر التفاعلي', fgs: ['color.border.strong'], bgs: BGS3, min: 3, light: 3.26, dark: 3.87 },
  { row: 'ألوان الأبناء مقابل السطح', fgs: KIN, bgs: ['color.bg.surface'], min: 3, light: 4.75, dark: 7.24 },
  { row: 'رمز أبيض/داكن على لون الابن', fgs: ['color.kin.on'], bgs: KIN, min: 4.5, light: 4.75, dark: 7.97 },
  { row: 'نص على لون الفعل', fgs: ['color.action.on'], bgs: ['color.action.primary'], min: 4.5, light: 7.53, dark: 8.9 },
];
const THEMES = ['light', 'dark'] as const;

// ---------------------------------------------------------------- tiny CSS reader for generateCss assertions
interface CssBlock {
  readonly prelude: string;
  readonly body: string;
  readonly ancestors: readonly string[];
}
function parseBlocks(input: string): CssBlock[] {
  const css = input.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: CssBlock[] = [];
  const stack: Array<{ prelude: string; start: number }> = [];
  let last = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '{') {
      stack.push({ prelude: css.slice(last, i).trim().replace(/'/g, '"'), start: i + 1 });
      last = i + 1;
    } else if (ch === '}') {
      const top = stack.pop();
      if (top) out.push({ prelude: top.prelude, body: css.slice(top.start, i), ancestors: stack.map((s) => s.prelude) });
      last = i + 1;
    } else if (ch === ';') {
      last = i + 1;
    }
  }
  return out;
}
/** Custom-property declarations made directly in a block body (nested blocks removed). */
function decls(body: string): Map<string, string> {
  let flat = '';
  let depth = 0;
  for (const ch of body) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (depth === 0) flat += ch;
  }
  const map = new Map<string, string>();
  for (const m of flat.matchAll(/(--[\w*-]+)\s*:\s*([^;]*)/g)) map.set(m[1] ?? '', (m[2] ?? '').trim());
  return map;
}
const cssVar = (semantic: string): string => `--${semantic.replace(/\./g, '-')}`;
const primVar = (primitive: string): string => `--prim-${primitive.replace(/\./g, '-')}`;
/** Resolve a declaration value (hex or var(--prim-…)) to an uppercase hex. */
function resolveValue(value: string, primitives: Record<string, string>): string | undefined {
  const hex = /^#[0-9a-f]{6}$/i.exec(value.trim());
  if (hex) return value.trim().toUpperCase();
  const ref = /^var\(\s*(--prim-[\w-]+)\s*(?:,[^)]*)?\)$/.exec(value.trim());
  if (!ref) return undefined;
  const name = Object.keys(primitives).find((p) => primVar(p) === ref[1]);
  return name ? primitives[name]?.toUpperCase() : undefined;
}
const toPx = (v: string): number | undefined => {
  const m = /^(-?\d*\.?\d+)(px|rem)$/.exec(v.trim());
  if (!m) return undefined;
  return m[2] === 'rem' ? Number(m[1]) * 16 : Number(m[1]);
};
const toMs = (v: string): number | undefined => {
  const m = /^(\d*\.?\d+)(ms|s)$/.exec(v.trim());
  if (!m) return undefined;
  return m[2] === 's' ? Number(m[1]) * 1000 : Number(m[1]);
};
// Same physical-CSS pattern as tools/guards/static-guards.mjs §5.
const PHYSICAL_CSS = /(^|[;{\s])(margin|padding|border)-(left|right)\s*:|(^|[;{\s])(left|right)\s*:|text-align\s*:\s*(left|right)|float\s*:\s*(left|right)/m;

// ================================================================= tests
describe('relativeLuminance / contrastRatio (WCAG 2.x)', () => {
  it('computes known luminance values', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 6);
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 6);
    expect(relativeLuminance('#808080')).toBeCloseTo(0.2159, 3);
  });

  it('white on black is 21:1, identical colours are 1:1', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 6);
    expect(contrastRatio('#0B5E61', '#0B5E61')).toBeCloseTo(1, 6);
  });

  it('is symmetric', () => {
    for (const [a, b] of [
      ['#FFFFFF', '#000000'],
      ['#646B73', '#F1EEE7'],
      ['#5CC3C2', '#111315'],
    ] as const) {
      expect(contrastRatio(a, b)).toBeCloseTo(contrastRatio(b, a), 10);
    }
  });

  it('matches well-known reference ratios', () => {
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
    expect(contrastRatio('#FFFFFF', '#0B5E61')).toBeCloseTo(7.53, 2); // T108 §2.3 "نص على لون الفعل"
  });
});

describe('resolveColors on the real tokens.json', () => {
  const resolved = resolveColors(loadTokens());

  it('resolves exactly the T108 §2.2 semantic colours plus the four documented additions', () => {
    expect(Object.keys(resolved).sort()).toEqual(Object.keys(ALL_COLORS).sort());
  });

  it.each(Object.entries(SPEC_COLORS))('%s equals the T108 §2.2 value in both themes', (name, [light, dark]) => {
    expect(resolved[name]).toEqual({ light, dark });
  });

  it.each(Object.entries(ADDITIONS))('addition %s has its documented value', (name, [light, dark]) => {
    expect(resolved[name]).toEqual({ light, dark });
  });

  // Light raised stays #FFFFFF and so legitimately equals light surface (elevation there comes from shadow);
  // the surface distinction is only demanded in dark, where elevation has no shadow.
  it.each(THEMES)('%s theme: color.bg.raised differs from color.bg.sunken', (theme) => {
    expect(resolved['color.bg.raised']?.[theme]).not.toBe(resolved['color.bg.sunken']?.[theme]);
  });

  it('dark theme: color.bg.raised differs from color.bg.surface', () => {
    expect(resolved['color.bg.raised']?.dark).not.toBe(resolved['color.bg.surface']?.dark);
  });

  it('returns uppercase #RRGGBB values', () => {
    for (const { light, dark } of Object.values(resolved)) {
      expect(light).toMatch(/^#[0-9A-F]{6}$/);
      expect(dark).toMatch(/^#[0-9A-F]{6}$/);
    }
  });
});

describe('tokens.json non-colour scales (T108 §2.4–§2.7, §3.2)', () => {
  const t = mutable(loadTokens());

  it('spacing comfortable/compact per §2.4 (4 px grid)', () => {
    expect(t.space).toEqual({
      'space.2xs': { comfortable: 2, compact: 2 },
      'space.xs': { comfortable: 4, compact: 4 },
      'space.sm': { comfortable: 8, compact: 6 },
      'space.md': { comfortable: 16, compact: 12 },
      'space.lg': { comfortable: 24, compact: 16 },
      'space.xl': { comfortable: 32, compact: 24 },
      'space.2xl': { comfortable: 48, compact: 32 },
    });
  });

  it('target and grid-row sizes per §2.4 (compact target ≥ 24, WCAG 2.5.8)', () => {
    expect(t.size['size.target.min']).toEqual({ comfortable: 44, compact: 32 });
    expect(t.size['size.row.grid']).toEqual({ comfortable: 48, compact: 36 });
    expect(t.size['size.target.min']?.compact).toBeGreaterThanOrEqual(24);
  });

  it('radius per §2.5', () => {
    expect(t.radius).toEqual({ 'radius.sm': 6, 'radius.md': 12, 'radius.lg': 20, 'radius.child': 24 });
  });

  it('elevation per §2.5: 0 has no shadow; dark mode never uses shadows; light shadows grow 1 → 3', () => {
    expect(Object.keys(t.elevation).sort()).toEqual(['elevation.0', 'elevation.1', 'elevation.2', 'elevation.3']);
    expect(t.elevation['elevation.0']).toEqual({ light: 'none', dark: 'none' });
    for (const level of ['elevation.1', 'elevation.2', 'elevation.3']) {
      expect(t.elevation[level]?.dark).toBe('none');
      expect(t.elevation[level]?.light).not.toBe('none');
    }
    expect(t.elevation['elevation.1']?.light).toMatch(/\b1px\b[\s\S]*\b2px\b/);
    expect(t.elevation['elevation.2']?.light).toMatch(/\b4px\b[\s\S]*\b16px\b/);
    expect(t.elevation['elevation.3']?.light).toMatch(/\b12px\b[\s\S]*\b32px\b/);
  });

  it('motion durations per §2.6, every reduced duration ≤ 120 ms', () => {
    const durations = Object.fromEntries(Object.entries(t.motion).map(([k, v]) => [k, v.duration]));
    expect(durations).toEqual({ 'motion.instant': 80, 'motion.quick': 160, 'motion.calm': 240, 'motion.celebrate': 600 });
    for (const m of Object.values(t.motion)) {
      expect(m.reduced).toBeGreaterThanOrEqual(0);
      expect(m.reduced).toBeLessThanOrEqual(120);
      expect(typeof m.easing).toBe('string');
    }
  });

  it('breakpoints per §2.7', () => {
    expect(t.breakpoint).toEqual({ 'bp.compact': 360, 'bp.medium': 600, 'bp.expanded': 1024, 'bp.wide': 1440 });
  });

  it('type scale with per-script line heights per §3.2', () => {
    expect(t.type).toEqual({
      'type.display': { size: 32, lineHeight: { ar: 1.45, en: 1.2 }, weight: 600 },
      'type.title.lg': { size: 24, lineHeight: { ar: 1.5, en: 1.25 }, weight: 600 },
      'type.title.md': { size: 20, lineHeight: { ar: 1.55, en: 1.3 }, weight: 600 },
      'type.body.lg': { size: 18, lineHeight: { ar: 1.75, en: 1.5 }, weight: 400 },
      'type.body.md': { size: 16, lineHeight: { ar: 1.7, en: 1.5 }, weight: 400 },
      'type.body.sm': { size: 14, lineHeight: { ar: 1.65, en: 1.45 }, weight: 400 },
      'type.label': { size: 14, lineHeight: { ar: 1.4, en: 1.3 }, weight: 500 },
      'type.numeric': { size: 16, lineHeight: { ar: 1.3, en: 1.3 }, weight: 500 },
    });
  });

  it('font stacks contain no remote URL (zero CDN)', () => {
    for (const stack of Object.values(t.font)) expect(stack).not.toMatch(/https?:|url\(/i);
    expect(Object.keys(t.font)).toEqual(expect.arrayContaining(['font.sans', 'font.naskh']));
  });
});

describe('validateTokens', () => {
  it('returns [] for the real tokens.json', () => {
    expect(validateTokens(loadTokens())).toEqual([]);
  });

  it('flags a semantic colour without a dark value', () => {
    const t = loadTokens();
    delete mutable(t).color['color.text.primary']?.dark;
    const errors = validateTokens(t);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes('color.text.primary'))).toBe(true);
  });

  it('flags a semantic colour without a light value', () => {
    const t = loadTokens();
    delete mutable(t).color['color.bg.canvas']?.light;
    expect(validateTokens(t).some((e) => e.includes('color.bg.canvas'))).toBe(true);
  });

  it('flags raw hex in the semantic layer (layers are enforced)', () => {
    const t = loadTokens();
    const entry = mutable(t).color['color.text.primary'];
    if (entry) entry.light = '#1D2023';
    expect(validateTokens(t).some((e) => e.includes('color.text.primary'))).toBe(true);
  });

  it('flags an unknown primitive reference', () => {
    const t = loadTokens();
    const entry = mutable(t).color['color.text.secondary'];
    if (entry) entry.dark = 'nosuchfamily.999';
    const errors = validateTokens(t);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors.some((e) => e.includes('nosuchfamily.999') || e.includes('color.text.secondary'))).toBe(true);
  });

  it('flags a malformed primitive (not #RRGGBB)', () => {
    for (const bad of ['#FFF', 'white', '#GGGGGG', 'rgb(0 0 0)']) {
      const t = loadTokens();
      const m = mutable(t);
      const primName = m.color['color.bg.canvas']?.light ?? '';
      m.primitive[primName] = bad;
      const errors = validateTokens(t);
      expect(errors.some((e) => e.includes(primName)), `primitive value ${bad}`).toBe(true);
    }
  });

  it('flags a component token that does not point at a semantic colour', () => {
    const t = loadTokens();
    const m = mutable(t);
    const primName = Object.keys(m.primitive)[0] ?? '';
    m.component['testWidget.surface.background'] = primName; // a primitive, not a semantic
    m.component['testWidget.surface.border'] = 'color.does.not.exist';
    const errors = validateTokens(t);
    expect(errors.some((e) => e.includes('testWidget.surface.background'))).toBe(true);
    expect(errors.some((e) => e.includes('testWidget.surface.border'))).toBe(true);
  });

  it('accepts the real component layer (every component token → a semantic colour)', () => {
    const m = mutable(loadTokens());
    expect(Object.keys(m.component).length).toBeGreaterThan(0);
    for (const target of Object.values(m.component)) expect(Object.keys(m.color)).toContain(target);
  });
});

describe('checkContrast on the real tokens + contrast-pairs.json', () => {
  const report = checkContrast(loadTokens(), loadPairs());

  it('passes with no errors', () => {
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
  });

  it('checks every pair in BOTH themes, every fg against every listed bg', () => {
    const pairs = mutablePairs(loadPairs()).pairs;
    for (const p of pairs) {
      for (const theme of THEMES) {
        for (const bg of p.bg) {
          const hit = report.results.find((r) => r.id === p.id && r.theme === theme && r.fg === p.fg && r.bg === bg);
          expect(hit, `${p.id} ${theme} ${p.fg} on ${bg}`).toBeDefined();
          expect(hit?.min).toBe(p.min);
        }
      }
    }
  });

  it('each result ratio is the WCAG ratio of the resolved colours', () => {
    const resolved = resolveColors(loadTokens());
    for (const r of report.results) {
      const fg = resolved[r.fg]?.[r.theme] ?? '';
      const bg = resolved[r.bg]?.[r.theme] ?? '';
      expect(r.ratio).toBeCloseTo(contrastRatio(fg, bg), 6);
      expect(r.pass).toBe(r.ratio >= r.min);
    }
  });

  describe.each(SPEC_ROWS)('T108 §2.3 row «$row»', (row) => {
    it.each(THEMES)('%s theme: all combinations present, min ≥ requirement, lowest ratio equals the spec figure', (theme) => {
      const ratios: number[] = [];
      for (const fg of row.fgs) {
        for (const bg of row.bgs) {
          // contrast is symmetric, so either orientation of the pair counts
          const hits = report.results.filter(
            (r) => r.theme === theme && ((r.fg === fg && r.bg === bg) || (r.fg === bg && r.bg === fg)),
          );
          expect(hits.length, `${theme}: no result for ${fg} on ${bg}`).toBeGreaterThan(0);
          for (const h of hits) {
            expect(h.min, `${theme}: ${fg} on ${bg} min`).toBeGreaterThanOrEqual(row.min);
            expect(h.pass).toBe(true);
            ratios.push(h.ratio);
          }
        }
      }
      const lowest = Math.min(...ratios);
      const figure = theme === 'light' ? row.light : row.dark;
      expect(Math.abs(lowest - figure), `${row.row} ${theme}: lowest ${lowest.toFixed(3)} vs spec ${figure}`).toBeLessThanOrEqual(0.01);
    });
  });

  it('reproduces the §2.3 parenthetical figures (status on its own background, light)', () => {
    const find = (fg: string, bg: string) =>
      report.results.find((r) => r.theme === 'light' && ((r.fg === fg && r.bg === bg) || (r.fg === bg && r.bg === fg)));
    expect(find('color.status.warning', 'color.status.warning.bg')?.ratio).toBeCloseTo(6.46, 1);
    expect(Math.abs((find('color.ai', 'color.ai.bg')?.ratio ?? 0) - 6.39)).toBeLessThanOrEqual(0.01);
  });

  it('decorative color.border.subtle is ~1.49:1 on surface and is not required to pass', () => {
    const resolved = resolveColors(loadTokens());
    expect(Math.abs(contrastRatio(resolved['color.border.subtle']?.light ?? '', resolved['color.bg.surface']?.light ?? '') - 1.49)).toBeLessThanOrEqual(0.01);
    expect(mutable(loadTokens()).color['color.border.subtle']?.decorative).toBe(true);
  });
});

describe('checkContrast failure modes (mutated in-memory copies)', () => {
  it('fails when muted text (light) drops below 4.5:1, naming the token and the theme', () => {
    const t = loadTokens();
    const m = mutable(t);
    m.primitive['testfail.500'] = '#8A9098';
    const entry = m.color['color.text.muted'];
    if (entry) entry.light = 'testfail.500';
    expect(validateTokens(t)).toEqual([]);
    const report = checkContrast(t, loadPairs());
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('color.text.muted') && e.includes('light'))).toBe(true);
    expect(report.results.some((r) => r.fg === 'color.text.muted' && r.theme === 'light' && !r.pass)).toBe(true);
    expect(report.results.filter((r) => r.fg === 'color.text.muted' && r.theme === 'dark').every((r) => r.pass)).toBe(true);
  });

  it('fails on a dark-only regression, naming dark', () => {
    const t = loadTokens();
    const m = mutable(t);
    m.primitive['testfail.700'] = '#5A6068';
    const entry = m.color['color.text.muted'];
    if (entry) entry.dark = 'testfail.700';
    const report = checkContrast(t, loadPairs());
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('color.text.muted') && e.includes('dark'))).toBe(true);
    expect(report.results.filter((r) => r.fg === 'color.text.muted' && r.theme === 'light').every((r) => r.pass)).toBe(true);
  });

  it('fails coverage when a new non-decorative semantic colour has no contrast pair', () => {
    const t = loadTokens();
    const m = mutable(t);
    m.primitive['testnew.500'] = '#123456';
    m.color['color.test.unpaired'] = { light: 'testnew.500', dark: 'testnew.500' };
    expect(validateTokens(t)).toEqual([]);
    const report = checkContrast(t, loadPairs());
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('color.test.unpaired'))).toBe(true);
  });

  it('fails when a pair names an unknown token', () => {
    const pairs = loadPairs();
    mutablePairs(pairs).pairs.push({ id: 'test-unknown', fg: 'color.text.nonexistent', bg: ['color.bg.canvas'], min: 4.5 });
    const report = checkContrast(loadTokens(), pairs);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('color.text.nonexistent'))).toBe(true);
  });

  it('fails when a pair lists an unknown background', () => {
    const pairs = loadPairs();
    mutablePairs(pairs).pairs.push({ id: 'test-unknown-bg', fg: 'color.text.primary', bg: ['color.bg.nonexistent'], min: 4.5 });
    const report = checkContrast(loadTokens(), pairs);
    expect(report.ok).toBe(false);
    expect(report.errors.some((e) => e.includes('color.bg.nonexistent'))).toBe(true);
  });

  it('decorative color.border.subtle needs no pair; a new decorative colour needs none either', () => {
    const pairs = loadPairs();
    const mp = mutablePairs(pairs);
    mp.pairs = mp.pairs
      .filter((p) => p.fg !== 'color.border.subtle')
      .map((p) => ({ ...p, bg: p.bg.filter((b) => b !== 'color.border.subtle') }))
      .filter((p) => p.bg.length > 0);
    const t = loadTokens();
    const m = mutable(t);
    m.primitive['testdeco.100'] = '#EEEEEE';
    m.color['color.test.decorative'] = { light: 'testdeco.100', dark: 'testdeco.100', decorative: true };
    const report = checkContrast(t, pairs);
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
  });
});

describe('generateCss', () => {
  const tokens = loadTokens();
  const m = mutable(tokens);
  const css = generateCss(tokens);
  const blocks = parseBlocks(css);
  const resolved = resolveColors(tokens);
  const semanticNames = Object.keys(resolved);

  const themeDecls = new Map<string, string>();
  for (const b of blocks.filter((b) => b.prelude.startsWith('@theme'))) for (const [k, v] of decls(b.body)) themeDecls.set(k, v);

  it('is deterministic', () => {
    expect(generateCss(loadTokens())).toBe(css);
    expect(generateCss(structuredClone(tokens))).toBe(css);
  });

  it('has a Tailwind @theme block that resets the default palette', () => {
    expect(css).toContain('@theme');
    expect(css).toMatch(/--color-\*\s*:\s*initial\s*;/);
  });

  it('defines every semantic colour in @theme with its light value', () => {
    for (const probe of ['--color-text-primary', '--color-ai-bg', '--color-kin-teal']) expect(themeDecls.has(probe), probe).toBe(true);
    for (const name of semanticNames) {
      const value = themeDecls.get(cssVar(name));
      expect(value, `${cssVar(name)} in @theme`).toBeDefined();
      expect(resolveValue(value ?? '', m.primitive), cssVar(name)).toBe(resolved[name]?.light);
    }
  });

  it('keeps primitives out of @theme, as --prim-* on :root', () => {
    for (const k of themeDecls.keys()) expect(k.startsWith('--prim-'), k).toBe(false);
    const rootDecls = new Map<string, string>();
    for (const b of blocks.filter((b) => b.prelude.includes(':root') && !b.ancestors.some((a) => a.startsWith('@media')))) {
      for (const [k, v] of decls(b.body)) rootDecls.set(k, v);
    }
    for (const [name, hex] of Object.entries(m.primitive)) {
      expect(rootDecls.get(primVar(name))?.toUpperCase(), primVar(name)).toBe(hex.toUpperCase());
    }
  });

  it('[data-theme="dark"] re-binds every semantic colour to its dark value', () => {
    const dark = new Map<string, string>();
    for (const b of blocks.filter((b) => b.prelude.includes('[data-theme="dark"]') && !b.ancestors.some((a) => a.startsWith('@media')))) {
      for (const [k, v] of decls(b.body)) dark.set(k, v);
    }
    expect(dark.size).toBeGreaterThan(0);
    for (const name of semanticNames) {
      expect(resolveValue(dark.get(cssVar(name)) ?? '', m.primitive), `${cssVar(name)} dark`).toBe(resolved[name]?.dark);
    }
  });

  it('prefers-color-scheme: dark applies the dark values unless <html data-theme="light">', () => {
    const inMedia = blocks.filter(
      (b) => b.ancestors.some((a) => /@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)/.test(a)) && b.prelude.includes(':not([data-theme="light"])'),
    );
    expect(inMedia.length).toBeGreaterThan(0);
    const sys = new Map<string, string>();
    for (const b of inMedia) for (const [k, v] of decls(b.body)) sys.set(k, v);
    for (const name of semanticNames) {
      expect(resolveValue(sys.get(cssVar(name)) ?? '', m.primitive), `${cssVar(name)} system-dark`).toBe(resolved[name]?.dark);
    }
  });

  it('defines comfortable spacing and [data-density="compact"] re-binds spacing/size to §2.4 compact values', () => {
    const compactBlocks = blocks.filter((b) => b.prelude.includes('[data-density="compact"]'));
    expect(compactBlocks.length).toBeGreaterThan(0);
    const compact = new Map<string, string>();
    for (const b of compactBlocks) for (const [k, v] of decls(b.body)) compact.set(k, v);
    const base = new Map<string, string>();
    for (const b of blocks.filter((b) => !b.prelude.includes('[data-density="compact"]') && !b.ancestors.some((a) => a.includes('[data-density')))) {
      for (const [k, v] of decls(b.body)) if (!base.has(k)) base.set(k, v);
    }
    const expected: Record<string, readonly [number, number]> = {
      '2xs': [2, 2], xs: [4, 4], sm: [8, 6], md: [16, 12], lg: [24, 16], xl: [32, 24], '2xl': [48, 32],
    };
    for (const [step, [comfortable, compactValue]] of Object.entries(expected)) {
      expect(toPx(base.get(`--spacing-${step}`) ?? ''), `--spacing-${step} comfortable`).toBe(comfortable);
      if (comfortable !== compactValue) expect(toPx(compact.get(`--spacing-${step}`) ?? ''), `--spacing-${step} compact`).toBe(compactValue);
    }
    const findPx = (map: Map<string, string>, part: string) => [...map].filter(([k]) => k.includes(part)).map(([, v]) => toPx(v));
    expect(findPx(compact, 'target')).toContain(32);
    expect(findPx(compact, 'row')).toContain(36);
    expect(findPx(base, 'target')).toContain(44);
    expect(findPx(base, 'row')).toContain(48);
  });

  it('sets per-script line heights for every type token under :lang(ar) / :lang(en) (§3.2)', () => {
    for (const lang of ['ar', 'en'] as const) {
      const langDecls = new Map<string, string>();
      for (const b of blocks.filter((b) => b.prelude.includes(`:lang(${lang})`))) for (const [k, v] of decls(b.body)) langDecls.set(k, v);
      expect(langDecls.size, `:lang(${lang}) block`).toBeGreaterThan(0);
      for (const [name, spec] of Object.entries(m.type)) {
        const slug = name.replace(/^type\./, '').replace(/\./g, '-');
        const want = spec.lineHeight[lang];
        const hit = [...langDecls].some(([k, v]) => k.includes(slug) && /^\d*\.?\d+$/.test(v) && Number(v) === want);
        expect(hit, `:lang(${lang}) ${name} line-height ${want}`).toBe(true);
      }
    }
  });

  it('prefers-reduced-motion caps every --motion-* duration at 120 ms', () => {
    const reduced = blocks.filter((b) => /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/.test(b.prelude));
    expect(reduced.length).toBeGreaterThan(0);
    const all = reduced.flatMap((b) => [...b.body.matchAll(/(--motion-[\w-]+)\s*:\s*([^;}]*)/g)].map((x) => [x[1] ?? '', (x[2] ?? '').trim()] as const));
    for (const slug of ['instant', 'quick', 'calm', 'celebrate']) {
      const times = all.filter(([k, v]) => k.includes(slug) && toMs(v) !== undefined);
      expect(times.length, `reduced --motion-*${slug}* duration`).toBeGreaterThan(0);
    }
    for (const [k, v] of all) {
      const ms = toMs(v);
      if (ms !== undefined) expect(ms, k).toBeLessThanOrEqual(120);
    }
  });

  it('emits the §2.6 durations outside the reduced-motion block', () => {
    const normal = blocks.filter((b) => !/prefers-reduced-motion/.test(b.prelude) && !b.ancestors.some((a) => /prefers-reduced-motion/.test(a)));
    const found = normal.flatMap((b) => [...decls(b.body)]).filter(([k]) => k.startsWith('--motion-'));
    for (const [slug, ms] of [['instant', 80], ['quick', 160], ['calm', 240], ['celebrate', 600]] as const) {
      expect(found.some(([k, v]) => k.includes(slug) && toMs(v) === ms), `--motion-${slug} ${ms}ms`).toBe(true);
    }
  });

  it('uses no physical CSS properties', () => {
    expect(PHYSICAL_CSS.test(css)).toBe(false);
  });

  it('contains no remote URLs (zero CDN)', () => {
    expect(css).not.toMatch(/https?:\/\//);
  });
});

describe('generateTs', () => {
  const tokens = loadTokens();
  const ts = generateTs(tokens);
  const resolved = resolveColors(tokens);

  it('is deterministic', () => {
    expect(generateTs(loadTokens())).toBe(ts);
    expect(generateTs(structuredClone(tokens))).toBe(ts);
  });

  it('exports the semantic colour map (every name with its light and dark value)', () => {
    expect(ts).toMatch(/\bexport\b/);
    for (const [name, { light, dark }] of Object.entries(resolved)) {
      expect(ts, name).toContain(name);
      expect(ts.toUpperCase(), `${name} light`).toContain(light);
      expect(ts.toUpperCase(), `${name} dark`).toContain(dark);
    }
  });
});
