/** Resolution layers, highest authority first (owner decision: country ← curriculum ← tenant ← school). */
export const PRECEDENCE = ['platform', 'country', 'curriculum', 'tenant', 'school'] as const;
export type LayerName = (typeof PRECEDENCE)[number];

export type Kind = 'compliance' | 'ceiling' | 'preference' | 'entitlement' | 'ops';
export type Merge = 'locked' | 'min' | 'max' | 'intersection' | 'union' | 'override';
export type ValueType = 'boolean' | 'integer' | 'enum' | 'string_list' | 'json';
export type Direction = 'lower_is_stricter' | 'higher_is_stricter';

export interface Definition {
  readonly kind: Kind;
  readonly value_type: ValueType;
  readonly enum?: readonly string[];
  readonly unit?: string;
  readonly default: unknown;
  readonly merge: Merge;
  readonly direction?: Direction;
  readonly owner_layer: LayerName;
  readonly default_note: string;
  readonly sources: readonly string[];
  readonly decision?: string;
}

export interface KeyDefinition extends Definition {
  readonly key: string;
  /** Star family this concrete key belongs to, e.g. `ai.stage1.<feature>`. */
  readonly family?: string;
}

/** A parametric ("star") family, e.g. `channels.<name>` with parameter `name`. */
export interface FamilyDefinition extends Definition {
  readonly pattern: string;
  readonly param: string;
  readonly members: readonly string[];
}

export interface Catalog {
  readonly $schema: string;
  readonly version: string;
  readonly precedence: readonly LayerName[];
  readonly families: readonly FamilyDefinition[];
  readonly keys: readonly KeyDefinition[];
}

/** Values one layer contributes (a profile document, the tenant's or the school's settings rows). */
export interface LayerValues {
  readonly layer: LayerName;
  /** Human-readable origin, e.g. `country:UAE@2026.12.0` or `school:<id>`. */
  readonly source: string;
  readonly values: Readonly<Record<string, unknown>>;
}

export type StepOutcome = 'default' | 'applied' | 'tightened' | 'rejected' | 'invalid' | 'ops_kill';

export interface ResolutionStep {
  readonly layer: LayerName | 'ops';
  readonly source: string;
  readonly value: unknown;
  readonly outcome: StepOutcome;
  readonly reason?: string;
  /** Items of an allow-list request that the higher layer does not permit. */
  readonly excluded?: readonly string[];
}

/** The effective value and WHY (T139 §1.1: computed server-side and recorded with its reason). */
export interface Resolution {
  readonly key: string;
  readonly value: unknown;
  readonly kind: Kind;
  readonly merge: Merge;
  readonly ownerLayer: LayerName;
  readonly trace: readonly ResolutionStep[];
}
