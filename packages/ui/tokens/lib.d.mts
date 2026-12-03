export type Theme = 'light' | 'dark';

export interface TokenDocument {
  readonly primitive: Readonly<Record<string, string>>;
  readonly color: Readonly<Record<string, { readonly light: string; readonly dark: string; readonly decorative?: boolean }>>;
  readonly component: Readonly<Record<string, string>>;
  readonly space: Readonly<Record<string, { readonly comfortable: number; readonly compact: number }>>;
  readonly size: Readonly<Record<string, { readonly comfortable: number; readonly compact: number }>>;
  readonly radius: Readonly<Record<string, number>>;
  readonly elevation: Readonly<Record<string, { readonly light: string; readonly dark: string }>>;
  readonly motion: Readonly<Record<string, { readonly duration: number; readonly easing: string; readonly reduced: number }>>;
  readonly breakpoint: Readonly<Record<string, number>>;
  readonly type: Readonly<Record<string, { readonly size: number; readonly lineHeight: { readonly ar: number; readonly en: number }; readonly weight: number }>>;
  readonly font: Readonly<Record<string, string>>;
}

export interface ContrastPair {
  readonly id: string;
  readonly fg: string;
  readonly bg: readonly string[];
  readonly min: number;
  readonly ref?: string;
}

export interface PairsDocument {
  readonly pairs: readonly ContrastPair[];
}

export interface ContrastResult {
  readonly id: string;
  readonly theme: Theme;
  readonly fg: string;
  readonly bg: string;
  readonly ratio: number;
  readonly min: number;
  readonly pass: boolean;
}

export function relativeLuminance(hex: string): number;
export function contrastRatio(a: string, b: string): number;
export function resolveColors(tokens: TokenDocument): Record<string, { light: string; dark: string }>;
export function validateTokens(tokens: TokenDocument): string[];
export function checkContrast(tokens: TokenDocument, pairsDoc: PairsDocument): { ok: boolean; errors: string[]; results: ContrastResult[] };
export function generateCss(tokens: TokenDocument): string;
export function generateTs(tokens: TokenDocument): string;
