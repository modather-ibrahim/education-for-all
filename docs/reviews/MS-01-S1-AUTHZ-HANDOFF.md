# MS-01 · الشريحة 1 (`feat/ms-01-authz`) — ملخص هندسي للمراجعة الباردة المستقلة (Claude Code)

- **الفرع:** `feat/ms-01-authz` (مُتفرّع من `main` عند الوسم `ms-00-sprint-1`، ولم يُدمج في `main`).
- **البيانات:** اصطناعية فقط (`ACTIVE-DECISIONS.md` §1).
- **فصل الوكلاء الثلاثة (Three-Agent Separation):**
  1. **الوكيل 1 (الاختبارات أولاً — `tests-first-author`، معزول):** قرأ `T100` و`T109` وعقود الأنواع فقط، وكتب 57 اختباراً فاشلاً (`Red Phase`) في الإيداع `2ac5c33` (مع تصحيح وحيد لسطر `supportGrant.validUntil` في `packages/authz/test/catalog-matrix.test.ts:255` ليلتزم بحد `72h` في `T100` §12.3).
  2. **الوكيل 2 (المنفّذ — Gemini Neon):** نفّذ `@pc/authz` و`AuthzGuard` و`AuthzController` وحارس المسارات `guard:authz-routes` دون إضعاف أي اختبار.
  3. **الوكيل 3 (المراجع البارد — Claude Code):** يُسلَّم إليه هذا الفرع الآن للمراجعة الباردة المستقلة قبل الدمج إلى `main`.

## 1. ما أُنجز في هذه الشريحة
| المكون | المضمون | المسار |
|---|---|---|
| المهارات الجديدة | إضافة مهارتَي `authz-hybrid-engine` و`iam-bff-audit-chain` إلى `.claude/skills/` و`AGENTS.md` و`CLAUDE.md` | `1ff7d97` |
| الكتالوج المغلق (`@pc/authz`) | **105 موارد**، **267 صلاحية** (`<module>.<resource>.<action>`)، **30 قالب دور** بضمانات `neverGrants` | `packages/authz/src/catalog.ts`, `templates.ts` |
| محرك القرار الهجين (7 خطوات) | `Tenant → Entitlement/Flags → Scoped Explicit Deny → Grant (Role/Live ReBAC/Delegation/Support/Emergency/API Client) → Conditions (MFA, Step-Up, GAL, Majority, SoD, ESC, DI-11) → Field Masks (FR-01..12) → Obligations` | `packages/authz/src/engine.ts` |
| «لماذا؟» و«ماذا لو؟» و`DEC-026` | تفسير ثنائي اللغة بالمحرك نفسه (`AZT-43`) مع حجب تفاصيل الخزنة (`vaultRedacted`)، و`RT-O1` و`ReportCardHold`، ومحاكاة الأثر، ومدققات `FS-AZ-02`/`FS-AZ-04` | `packages/authz/src/explain.ts`, `policy-validators.ts` |
| حارس NestJS ونقاط API | `AuthzGuard` (رفض مغلق افتراضياً)، وعقود Zod + OpenAPI 3.1 لـ `/v1/authz/explain` و`/v1/authz/simulate`، وتوسيم كل المتحكمات الستة | `apps/api/src/auth/`, `apps/api/src/controllers/authz.controller.ts` |
| حارس CI للمسارات (`FS-AZ-05` / `AZT-42`) | يفشل البناء لأي مسار بلا `@PublicRoute()` / `@AuthenticatedSelfRoute()` / `@RequirePermission()` من الكتالوج المغلق | `tools/guards/authz-routes-guard.mjs`, `package.json`, `.github/workflows/ci.yml` |

## 2. نتائج الفحوص الآلية (بعد آخر تعديل)
- `pnpm.cmd -r run typecheck`: **نجح** (`12/12` حزمة).
- `pnpm.cmd lint`: **نظيف** (صفر أخطاء، صفر تحذيرات).
- `pnpm.cmd guard:all`: **9/9 حراس خضراء** (بما فيها `guard:openapi` و`guard:boundaries` على 157 وحدة و`guard:authz-routes` على 6 متحكمات و267 صلاحية).
- `pnpm.cmd -r run test`: **86/86 اختبار وحدة ناجح**:
  - `@pc/authz`: **57/57** (تشمل كل **8,010 خلية** من مصفوفة `267 × 30`، و**45 سيناريو `AZT-01..45`**، و7 اختبارات لـ `explain`/`simulateWhatIf`/`DEC-026`/`validateExplicitDeny`/`validateCustomRole`).
  - `@pc/api` (unit): **5/5** (تشمل إثبات فشل `guard:authz-routes` على مسار غير محمي — `AZT-42`).
  - `@pc/flags-catalog`: **11/11**، `profiles`: **6/6**، `@pc/i18n`: **3/3**، `@pc/worker`: **4/4**.

## 3. ما هو مؤجّل صراحةً للشريحة التالية من `MS-01`
- ربط `SessionGuard` بالتحقق الفعلي من **MFA (`NFR-SEC-02`)**، و**رفع التحقق (`15m`)**، و**النطاق الفرعي / جلسة BFF** (ملاحظات `MS-00` + `FS-IAM-01..03`). حالياً يمرّر `AuthzGuard` قيماً افتراضية للجلسة إلى أن تُستكمل شريحة IAM/BFF.
- **تهيئة المستأجر (`FS-TEN-01`)**، و**`F1` لوثائق الهوية عبر الفروع**، و**وصول الدعم (`FS-TRU-06`)**، و**سلسلة بصمات التدقيق (`prev_hash`)**.
- اختبارات التكامل على حاوية PostgreSQL لـ `POST /v1/authz/explain` و`POST /v1/authz/simulate`.
