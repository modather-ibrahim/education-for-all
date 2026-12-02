import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

/** Font families embedded in every PDF. Files come from installed @fontsource packages (OFL-1.1): no CDN. */
export const FONT_FAMILIES = ['IBM Plex Sans Arabic', 'Noto Naskh Arabic'] as const;

const FACES: Array<{ family: (typeof FONT_FAMILIES)[number]; pkg: string; file: string; weight: 400 | 700; range: string }> = [];
for (const weight of [400, 700] as const) {
  FACES.push(
    { family: 'IBM Plex Sans Arabic', pkg: '@fontsource/ibm-plex-sans-arabic', file: `ibm-plex-sans-arabic-arabic-${weight}-normal.woff2`, weight, range: 'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC' },
    { family: 'IBM Plex Sans Arabic', pkg: '@fontsource/ibm-plex-sans-arabic', file: `ibm-plex-sans-arabic-latin-${weight}-normal.woff2`, weight, range: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
    { family: 'Noto Naskh Arabic', pkg: '@fontsource/noto-naskh-arabic', file: `noto-naskh-arabic-arabic-${weight}-normal.woff2`, weight, range: 'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0897-08E1, U+08E3-08FF, U+200C-200E, U+2010-2011, U+204F, U+2E41, U+FB50-FDFF, U+FE70-FE74, U+FE76-FEFC' },
    // Latin subset too, so spaces, digits and punctuation never fall back to a system font.
    { family: 'Noto Naskh Arabic', pkg: '@fontsource/noto-naskh-arabic', file: `noto-naskh-arabic-latin-${weight}-normal.woff2`, weight, range: 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD' },
  );
}

let cached: string | undefined;

/** @font-face rules with the font bytes inlined as data: URLs, so rendering needs no network at all. */
export function embeddedFontCss(): string {
  if (cached) return cached;
  cached = FACES.map((f) => {
    const bytes = readFileSync(require.resolve(`${f.pkg}/files/${f.file}`));
    return `@font-face{font-family:'${f.family}';font-style:normal;font-weight:${f.weight};font-display:block;src:url(data:font/woff2;base64,${bytes.toString('base64')}) format('woff2');unicode-range:${f.range};}`;
  }).join('\n');
  return cached;
}
