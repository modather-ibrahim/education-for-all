import type { Catalog, Definition } from './types.js';

const cell = (v: unknown) => String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const fmt = (d: Definition) => (d.default === null ? '—' : `\`${JSON.stringify(d.default)}\``);
const dir = (d: Definition) => (d.direction ? ` (${d.direction === 'lower_is_stricter' ? '↓ أشد' : '↑ أشد'})` : '');

/** Renders the documentation table. GENERATED: CI fails when docs/generated/FLAGS-CATALOG.md drifts. */
export function renderCatalogMarkdown(catalog: Catalog): string {
  const lines: string[] = [];
  lines.push('<!-- GENERATED from packages/flags-catalog/catalog/catalog.json — do not edit by hand. Run `pnpm --filter @pc/flags-catalog docs`. -->');
  lines.push(`# كتالوج المفاتيح والإعدادات (\`C-04\`) — الإصدار ${catalog.version}`);
  lines.push('');
  lines.push(`**ترتيب الأسبقية:** ${catalog.precedence.map((l) => `\`${l}\``).join(' ← ')}. الطبقات حتى \`owner_layer\` تحسم القيمة الأساس، والطبقات الأدنى منها **تُضيّق فقط** وفق \`merge\`.`);
  lines.push('');
  lines.push('| `merge` | المعنى |');
  lines.push('|---|---|');
  lines.push('| `locked` | لا تضبطه إلا الطبقات حتى المالك؛ ما دونها مرفوض |');
  lines.push('| `override` | الأقرب حتى المالك يغلب؛ ما دونه مرفوض |');
  lines.push('| `min` | ما دون المالك يقبل الأصغر فقط (الأصغر أشد) |');
  lines.push('| `max` | ما دون المالك يقبل الأكبر فقط (الأكبر أشد) |');
  lines.push('| `intersection` | قائمة سماح: الطلب ∩ المسموح، ويُستبعد غير المسموح ويُسجَّل |');
  lines.push('| `union` | مجموعة إلزامية: يضيف ما دون المالك ولا يحذف |');
  lines.push('');
  lines.push(`## المفاتيح (${catalog.keys.length})`);
  lines.push('');
  lines.push('| المفتاح | النوع | القيمة | الافتراضي | المالك | `merge` | العائلة | ملاحظة الافتراضي | المصادر |');
  lines.push('|---|---|---|---|---|---|---|---|---|');
  for (const k of catalog.keys) {
    const type = k.value_type === 'enum' ? `enum(${(k.enum ?? []).join('/')})` : k.value_type + (k.unit ? ` [${k.unit}]` : '');
    lines.push(`| \`${k.key}\` | \`${k.kind}\` | ${cell(type)} | ${cell(fmt(k))} | \`${k.owner_layer}\` | \`${k.merge}\`${dir(k)} | ${k.family ? `\`${cell(k.family)}\`` : ''} | ${cell(k.default_note)} | ${cell(k.sources.join('، '))} |`);
  }
  lines.push('');
  lines.push(`## العائلات النجمية (${catalog.families.length})`);
  lines.push('');
  lines.push('| النمط | المعامل | النوع | الافتراضي | المالك | `merge` | الأعضاء المسجّلون |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const f of catalog.families) {
    lines.push(`| \`${cell(f.pattern)}\` | \`${f.param}\` | \`${f.kind}\` | ${cell(fmt(f))} | \`${f.owner_layer}\` | \`${f.merge}\`${dir(f)} | ${f.members.map((m) => `\`${m}\``).join('، ') || '—'} |`);
  }
  lines.push('');
  return lines.join('\n');
}
