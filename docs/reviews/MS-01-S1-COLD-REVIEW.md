# MS-01 · الشريحة 1 (`feat/ms-01-authz`) — تقرير المراجعة الباردة المستقلة

- **الحكم:** **BLOCKED** ❌
- **المراجَع:** `git diff main..feat/ms-01-authz` عند الإيداع **`184bbee`** (3 إيداعات: `1ff7d97`، `2ac5c33`، `184bbee`).
- **المراجع:** الوكيل 3 (Claude Code، مراجعة باردة؛ مهارة `cold-security-review`). **التاريخ:** 2026-12-02.
- **المراجع المعيارية:** `T100` (§4–§17)، `T109` (`FS-AZ-01..05`)، `docs/reviews/MS-01-S1-AUTHZ-HANDOFF.md`.
- **لم يُعدَّل أي ملف في الفرع أثناء المراجعة.** المجسّات أدناه شُغّلت مؤقتاً ثم حُذفت، والشجرة نظيفة.

## 1. خط البناء (Docker 29.9.3، PostgreSQL 18 حقيقي)
| الأمر | النتيجة |
|---|---|
| `pnpm typecheck` | 12/12 ✅ |
| `pnpm lint` | نظيف ✅ |
| `pnpm guard:all` | 9/9 ✅ |
| `pnpm test` | 86 ✅ (authz 57، api 5، catalog 11، profiles 6، i18n 3، worker 4) |
| `pnpm test:integration` | 38 ✅ (db 22، api 15، worker 1) |

> **تنبيه جوهري:** اختبارات التكامل الـ15 في `apps/api` **مطابقة لـ`MS-00` بلا تغيير**؛ لا يمر أي منها بمسار رفض في `AuthzGuard` ولا بـ`/v1/authz/*`. **الخط الأخضر لا يشهد لمسار التخويل في الواجهة.**

## 2. ما تحقّق منه المراجع مستقلاً وهو سليم
- **الكتالوج:** 105 موارد و267 صلاحية و30 قالباً، فريدة كلها، وكل معرف بصيغة `module.resource.action`؛ و28 فعلاً متمايزاً (12 عاماً + أفعال المجال، مطابق لـ`T100` §5).
- **الخزنة:** الصلاحيات التسع ممنوحة فقط لـ`RT-11@N`، و`RT-13@C`، و`RT-14@C` (+`cares_for`)، و`RT-30@G` (+`health_consent`). و`RT-P1` بنطاق `PLATFORM` حصراً.
- **ترتيب المحرك:** المستأجر (404) ← الاستحقاق ← المنع قبل المنح ← الرفض الافتراضي ← الشروط ← الأقنعة ← الالتزامات؛ والصلاحية غير المعروفة تُرفض؛ و`K/Q/G/M/N` لا تُشتق من نطاق أعلى؛ والنطاق الهرمي لا يحتوي الخزنة.
- لا يمس الفرع `packages/db` ولا RLS ولا الصادر ولا أسبقية كتالوج المفاتيح.

## 3. موانع الدمج (مثبتة بالتنفيذ)
| # | الموضع | الخلل | المرجع | الدليل |
|---|---|---|---|---|
| **B1** | `apps/api/src/auth/authz.guard.ts:51-52` | `hasMfa: true` و`stepUpVerifiedAt: now` ثابتتان: التحقق المتعدد ورفع التحقق **مفتوحان دائماً**. يناقض وصف التسليم «رفض مغلق افتراضياً» | `T100` §2.2، §2.4 | ALLOW لـ`iam.account.reset_mfa` و`authz.role.create` و`tenancy.identity_document.view_full` دون رفع تحقق |
| **B2** | `authz.guard.ts:28,31-44,62`؛ ومثله `authz.controller.ts:32-45` | الإسنادات **مصطنعة** من نص الدور، و`scopeTargetId` من `campusId` **الذي يرسله العميل**؛ فيتحقق شرط النطاق ذاتياً ويصير مسؤول الفرع مسؤولاً للمستأجر | `T100` §4.5 الخطوة 4 | ALLOW بـ`campusId: 'campus-NOT-MINE'` |
| **B3** | `packages/authz/src/engine.ts:119-139` | طبقة `RT-O1` **لا تولّد منعاً** لأفعال الكتابة | `T100` §7، §10 | RT-02 + RT-O1 في الفرع نفسه ← ALLOW لـ`tenancy.structure.create` |
| **B4** | `engine.ts:261-263` | `customPermissions` تمنح بلا استشارة `neverGrants`؛ `evaluate()` لا يقرأ الضمانات إطلاقاً | `T100` §7 («تُفرض حتى على المستنسخ»)، §4.2 | مستنسخ RT-02 + `wellbeing.safeguarding.view` ← **ALLOW على الخزنة** |
| **B5** | `tools/guards/authz-routes-guard.mjs:12-14`؛ `apps/api/src/app.module.ts:39` | الحارس لا يتعمق في المجلدات ويقتصر على `*.controller.ts`؛ و`AuthzGuard` ليس `APP_GUARD`، فمتحكم ينسى `@UseGuards` يعمل **بلا تخويل وقت التشغيل** | `AZT-42`، `FS-AZ-05`، `NFR-SEC-01` | متحكم بلا قاعدة في `controllers/admin/` وفي `*.routes.ts` ← `ok`، خروج 0 |

## 4. يجب إصلاحه في هذه الشريحة
| # | الموضع | الخلل | المرجع |
|---|---|---|---|
| **H1** | `packages/authz/src/templates.ts:854-855` (والضمانات :862) | `RT-22` يمنح `inspection.snapshot.create` و`inspection.evidence_pack.create` (كتابة)، وضماناته `noVault` فقط. **واختبار الضمانات** `test/catalog-matrix.test.ts:417-447` **دائري** (يقارن القالب بضماناته المرمّزة)؛ يجب ترميز ضمانات `T100` §7 مستقلاً | `T100` §7 (RT-22: «الكتابة؛ والخزنة») |
| **H2** | `apps/api/src/controllers/authz.controller.ts:34-57` | «لماذا؟» تفسّر **مستخدماً مُختلَقاً** من `targetRoleTemplates` (افتراضه `RT-02`) مع `hasMfa: true`، وتتجاهل إسنادات الهدف ومنعه وعلاقاته الحقيقية؛ ولا تتحقق من عضوية الهدف في المستأجر | `FS-AZ-03` (المدخلات: مستخدم ومورد وفعل)، `AZT-43` |
| **H3** | `documents.controller.ts:26`؛ `files.controller.ts:29` | إصدار شهادة رسمية (أمر) بصلاحية **عرض** `academic.report_card.view` (ممنوحة لـRT-30/RT-31)؛ ورفع الملفات بـ`tenancy.person.edit` | `T100` §6 (الفعل يطابق الأثر) |
| **H4** | `engine.ts:449-456`؛ `authz.guard.ts:46-72` | الخطوة 2 تُتخطى عند غياب `enabledModules`/`entitlements`، والحارس لا يمرّرها ولا `killSwitches`: الوحدة المعطلة ومفتاح الإيقاف لا يُطبَّقان في الواجهة | `T100` §4.5 الخطوة 2؛ `T110` §6.5 |

## 5. متوسطة ومنخفضة
| # | الموضع | الخلل | المرجع |
|---|---|---|---|
| M1 | `templates.ts:841`؛ `engine.ts:150` | `RT-21` يرى الهوية الرسمية كاملة ومستثنى من `FR-01` | `T100` §11 `FR-01` (RT-15 وصاحبها فقط) |
| M2 | `engine.ts:282` | تفويض **الاعتماد المالي** غير مقيد (يُمنع للخزنة فقط) | `T100` §12.5 |
| M3 | `engine.ts:224-228` | الوصول الطارئ لأي قالب موظفين في أي فرع، بلا تحقق من نطاق الطالب | `T100` §12.2 («موظف مسند») |
| M4 | `authz.guard.ts:61` | `state: 'draft'` ثابتة، ولا `creatorId` ولا `targetUserId`: قفل السنة (`engine.ts:325`) و`SOD` (`:359`) و`ESC-2` (`:361`) خاملة في الواجهة | `T100` §4.4، §12.1 |
| M5 | `catalog-matrix.test.ts:380-388` | سلبيات النطاق الشقيق فقط، بلا **النطاق الأوسع**؛ ولا تكامل لمسارات الرفض في الواجهة | `T100` §17.1 (1) |
| L1 | `engine.ts:252-253` | فشل منح الدعم يُرجع مبكراً ويتجاهل إسنادات المستخدم الأخرى (مغلق، لكنه خطأ صحة) | — |
| L2 | `policy-validators.ts:9-37` | المنع الصريح بلا انتهاء أو مراجعة إلزامية، و`ESC-1` غير مطبق على نمطي `resource` و`all_writes` | `T100` §10 |
| L3 | `docs/reviews/MS-01-S1-AUTHZ-HANDOFF.md` §1 | وصف `AuthzGuard` بـ«رفض مغلق افتراضياً» غير دقيق (انظر B1، B2، H4)، ولم يُذكر تشغيل `test:integration` | — |

## 6. شرط رفع الحظر (للمنفّذ)
1. إصلاح **B1–B5** و**H1–H4**.
2. تحويل المجسّات أدناه إلى **اختبارات دائمة** في الفرع، **وكلها تتوقع DENY** (أو فشل الحارس).
3. **اختبارات تكامل** في `apps/api` على PostgreSQL حقيقي لمسار رفض واحد على الأقل لكل من: رفع التحقق، والنطاق، و`RT-O1`، والوحدة المعطلة، و`/v1/authz/explain` لمستخدم حقيقي.
4. إعادة تشغيل `pnpm typecheck && pnpm lint && pnpm guard:all && pnpm test && pnpm test:integration`، ثم **مراجعة باردة ثانية** على الإيداع الجديد.

### 6.1 مجسّات القبول (أعاد المراجع تشغيلها على `184bbee`: النتيجة الحالية ALLOW، والمطلوب DENY)

**أ. `AuthzGuard`** — `apps/api/test/*.unit.test.ts`:
```ts
import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import { AUTHZ_POLICY_KEY } from '../src/auth/authz.decorator.js';
import { AuthzGuard } from '../src/auth/authz.guard.js';

const T = '0190f5a0-0000-7000-8000-00000000000a';
function run(permission: string, roles: string[], params: Record<string, string> = {}) {
  const handler = () => undefined;
  Reflect.defineMetadata(AUTHZ_POLICY_KEY, { mode: 'permission', permission }, handler);
  const tenant = { principal: () => ({ userId: 'u-actor', email: 'x@synthetic.test', tenantId: T, roles }) };
  const guard = new AuthzGuard(new Reflector(), tenant as never);
  const ctx = { getHandler: () => handler, getClass: () => class {}, switchToHttp: () => ({ getRequest: () => ({ params }) }) };
  try { return guard.canActivate(ctx as never) ? 'ALLOW' : 'DENY'; } catch { return 'DENY'; }
}
// كلها يجب أن تكون 'DENY':
run('tenancy.identity_document.view_full', ['registrar']);                        // B1
run('iam.account.reset_mfa', ['school_admin']);                                   // B1
run('authz.role.create', ['school_admin']);                                       // B1
run('tenancy.structure.create', ['school_admin'], { campusId: 'campus-NOT-MINE' }); // B2
run('tenancy.structure.create', ['school_admin', 'read_only']);                   // B3
```

**ب. المحرك** — `packages/authz/test/*.test.ts`:
```ts
const now = new Date('2026-12-02T10:00:00Z');
const T = '0190f5a0-0000-7000-8000-00000000000a', C1 = 'campus-1';
const req = (ras: unknown[], over: object = {}) => ({
  subject: { userId: 'u1', tenantId: T, hasMfa: true, stepUpVerifiedAt: now, roleAssignments: ras, relationships: [] },
  resource: { type: 'tenancy.structure', tenantId: T, scope: { tenantId: T, campusId: C1 }, state: 'draft' },
  action: 'tenancy.structure.create',
  context: { tenantId: T, now, channel: 'web' }, ...over,
});
const admin = { id: 'a1', roleId: 'school_admin', templateId: 'RT-02', scope: 'C', scopeTargetId: C1 };
const ro = { id: 'r1', roleId: 'read_only', templateId: 'RT-O1', scope: 'C', scopeTargetId: C1 };
const clone = { ...admin, id: 'c1', customPermissions: ['wellbeing.safeguarding.view'] };
evaluate(req([admin, ro]) as never).allowed;          // B3: يجب false
evaluate(req([clone], {
  resource: { type: 'wellbeing.safeguarding', tenantId: T, scope: { tenantId: T, campusId: C1 } },
  action: 'wellbeing.safeguarding.view',
  context: { tenantId: T, now, channel: 'web', purpose: 'review' },
}) as never).allowed;                                 // B4: يجب false
```

**ج. حارس المسارات (B5):** كل من الملفين التاليين **يجب أن يُفشل** `node tools/guards/authz-routes-guard.mjs` (خروج ≠ 0):
```ts
// apps/api/src/controllers/admin/backdoor.controller.ts   و   apps/api/src/controllers/backdoor2.routes.ts
import { Controller, Get } from '@nestjs/common';
@Controller('backdoor')
export class BackdoorController {
  @Get()
  open() { return 'no policy'; }
}
```
وأُضيف إلى ذلك: تسجيل `AuthzGuard` حارساً عاماً (`APP_GUARD`) مغلقاً افتراضياً، وفحص عند الإقلاع لكل معالج مسجّل (`DiscoveryService`) يرفض الإقلاع لمسار بلا سياسة.
