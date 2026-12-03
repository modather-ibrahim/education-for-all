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

## 2. نتائج الفحوص الآلية (بعد معالجة المراجعتين الأولى والثانية `R1–R3`)
- `pnpm.cmd -r run build` و`pnpm.cmd -r run typecheck`: **نجح** (`12/12` حزمة في مساحة العمل).
- `pnpm.cmd lint`: **نظيف** (صفر أخطاء، صفر تحذيرات).
- `pnpm.cmd guard:all`: **9/9 حراس خضراء** (تشمل `guard:boundaries` و`guard:openapi` و`guard:authz-routes` العودي على كل ملفات `.ts` غير الاختبارية مع التحقق من تسجيل `SessionGuard` و`AuthzGuard` كحارسين عامَّين `APP_GUARD` و`RoutePolicyVerifier`).
- `pnpm.cmd -r run test`: **99/99 اختبار وحدة ناجح**:
  - `@pc/authz`: **68/68** (تشمل كل **8,010 خلية** من مصفوفة `267 × 30`، و**45 سيناريو `AZT-01..45`**، واختبارات `SPEC_INVARIANTS` المستقلة شاملةً `RT-19` و`RT-20` و`RT-30`، والنطاقات الأوسع `C/P/L/D/S`، و**11** اختبار تصليب أمني في `packages/authz/test/security-hardening.test.ts`، و7 اختبارات `explain`/`simulateWhatIf`/`DEC-026`/`policy-validators`).
  - `@pc/api` (unit): **7/7** (تشمل إثبات فشل `RoutePolicyVerifier` عند غياب التوسيم أو غياب `resourceLoader` على مسار `SOD-1/3`، وحجب الخزنة في `lan` بلا MFA، وإرجاع `404` للمدرسة الشقيقة، وإثبات فشل `guard:authz-routes` على `controllers/admin/` و`*.routes.ts`).
  - `@pc/flags-catalog`: **11/11**، `profiles`: **6/6**، `@pc/i18n`: **3/3**، `@pc/worker`: **4/4**.
- `pnpm.cmd -r --workspace-concurrency=1 run test:integration` (على حاويات **Docker PostgreSQL 18** حقيقية): **45/45 اختبار تكامل ناجح**:
  - `@pc/db`: **22/22** (`outbox-relay` 5، `numbering-operations` 8، `rls` 9).
  - `@pc/api`: **22/22** (`api.int.test.ts` 15/15، و`authz.int.test.ts` 7/7 التي تثبت `B1` برمز السبب `STEP_UP_REQUIRED` و`B2/R3` و`R1/R2/R3` على الشهادات بلا كاشف وجود، و`B3`، و`H2`، و`H3`، و`H4` + `simulate`).
  - `@pc/worker`: **1/1** (`worker.int.test.ts`).

## 3. سجل معالجة المراجعة الباردة الثانية (`R1–R3` وقرار `MFA` في `lan` وملاحظات §5)
| المعرّف | المعالجة المنفّذة | الملفات المعدّلة | إثبات الاختبار |
|---|---|---|---|
| **R1** | تغيير `GET /v1/documents/:id` و`/content` من `reports.list.list` إلى `academic.report_card.view` مع ربط كل شهادة بـ`schoolId` في `core_audit.audit_log` وتحميلها خادمياً عبر `ResourcePolicyLoader` (منع `RT-22` من تنزيل الشهادات) | `apps/api/src/controllers/documents.controller.ts`, `apps/api/src/auth/resource-policy.loader.ts` | `apps/api/test/authz.int.test.ts` (`RT-22` يتلقى `403` لكل من الموجود وغير الموجود) |
| **R2** | حذف قراءة `creatorId` من جسم الطلب وحذف استنتاج `state` من فعل HTTP في `AuthzGuard`؛ وإضافة `ResourcePolicyLoader` لتحميل `campusId`/`creatorId`/`state` من PostgreSQL تحت RLS؛ وإغلاق `SOD_CREATOR_UNVERIFIED` و`UNPUBLISHED_RESOURCE` في `engine.ts`، مع فحص `SOD-1/3` في `RoutePolicyVerifier` | `apps/api/src/auth/resource-policy.loader.ts`, `apps/api/src/auth/authz.guard.ts`, `apps/api/src/auth/route-policy.verifier.ts`, `apps/api/src/controllers/schools.controller.ts`, `packages/authz/src/engine.ts` | `apps/api/test/authz.unit.test.ts`, `packages/authz/test/security-hardening.test.ts`, `apps/api/test/authz.int.test.ts` |
| **R3** | إرجاع `OUT_OF_SCOPE_404` (`httpStatusHint: 404`) عند الوصول لمورد معرَّف خارج نطاق الدور داخل المستأجر، واحترام `decision.httpStatusHint` في `AuthzGuard`، وإرجاع `404` متطابق مع غير الموجود (`AZ-11` / `NFR-SEC-12`) مع فحص الأهلية قبل إرجاع `404` لمنع كشف الوجود لغير المخوَّلين | `packages/authz/src/engine.ts`, `packages/authz/src/explain.ts`, `apps/api/src/auth/authz.guard.ts` | `apps/api/test/authz.int.test.ts`, `apps/api/test/authz.unit.test.ts`, `packages/authz/test/security-hardening.test.ts` |
| **MFA في `lan` (§5.1)** | اعتماد قرار المالك في [TADR-13](file:///c:/Projects/platform-core/docs/TADR-13-Offline-and-LAN.md): إبقاء TOTP اختيارياً في `lan` للأدوار الإدارية والعادية، مع **إلزام `MFA` دائماً لأدوار الخزنة (`RT-13` و`RT-14`) والوصول للخزنة حتى في `lan`**، واحترام `auth.mfa.required_roles` خارج `lan` | `packages/authz/src/engine.ts`, `packages/authz/src/types.ts`, `apps/api/src/auth/tenant-entitlements.ts`, `apps/api/src/auth/session.guard.ts`, `docs/TADR-13-Offline-and-LAN.md` | `packages/authz/test/security-hardening.test.ts`, `apps/api/test/authz.unit.test.ts` |
| **§5.3 / §5.4 / §5.5** | تقييد `wellbeing` (`module.behaviour`) و`ai` (`ai.platform.enabled`) و`inspection` (`module.inspection.*`) بدل اعتبارها مستحقة دائماً في `CORE_MODULES`؛ ودعم جلسة الفاعل في الاستعلام الذاتي لـ `/v1/authz/explain`؛ وتأكيد `STEP_UP_REQUIRED` في `Probe B1`؛ وإضافة `RT-19` و`RT-20` و`RT-30` إلى `SPEC_INVARIANTS` | `apps/api/src/auth/tenant-entitlements.ts`, `apps/api/src/controllers/authz.controller.ts`, `packages/authz/test/catalog-matrix.test.ts`, `apps/api/test/authz.int.test.ts` | `packages/authz/test/catalog-matrix.test.ts`, `apps/api/test/authz.int.test.ts` |

## 4. سجل معالجة المراجعة الباردة الأولى — 16/16 (`B1–B5`, `H1–H4`, `M1–M5`, `L1–L2`)
| المعرّف | المعالجة المنفّذة | الملفات المعدّلة | إثبات الاختبار |
|---|---|---|---|
| **B1** | إغلاق افتراضي صارم للجلسة (`mfaVerified: false`, `stepUpVerifiedAt: undefined`) وتمرير `mfaRequiredForSensitiveRoles: config.profile !== 'lan'` (وفق `TADR-13` §3) | `packages/ports/src/auth.ts`, `apps/api/src/auth/better-auth.adapter.ts`, `apps/api/src/auth/authz.guard.ts`, `packages/authz/src/engine.ts` | `apps/api/test/authz.int.test.ts`, `apps/api/test/authz.unit.test.ts` |
| **B2** | بناء `RoleAssignment[]` حصرياً من `memberships.school_id` في DB؛ إرجاع `404` لنطاق مدرسة خارج المستأجر (`AZ-11`/`AZT-02`) و`403` لمدرسة شقيقة خارج نطاق العضو | `apps/api/src/auth/session.guard.ts`, `apps/api/src/auth/authz.guard.ts`, `apps/api/src/seed.ts`, `apps/api/src/controllers/schools.controller.ts` | `apps/api/test/authz.int.test.ts`, `apps/api/test/api.int.test.ts` |
| **B3** | توليد منع صريح `RT_O1_READ_ONLY` (`all_writes`) داخل `matchExplicitDeny()` لأي إسناد `RT-O1` فعّال ضمن النطاق | `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts`, `apps/api/test/authz.int.test.ts` |
| **B4** | فرض ضمانات `neverGrants` وقت التشغيل في `findMatchingGrant()` حتى على الأدوار المستنسخة و`customPermissions` وحجب الخزنة عن غير قوالبها | `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts` |
| **B5** | تسجيل `SessionGuard` و`AuthzGuard` كحارسَين عامَّين (`APP_GUARD`)، وإضافة `RoutePolicyVerifier` عند الإقلاع، وتوسيع `authz-routes-guard.mjs` لفحص كل ملفات `.ts` عودياً | `apps/api/src/app.module.ts`, `apps/api/src/auth/route-policy.verifier.ts`, `tools/guards/authz-routes-guard.mjs` | `apps/api/test/authz.unit.test.ts` |
| **H1** | جعل `RT-22` قراءة فقط مع `forbiddenActions: [...ALL_WRITE_ACTIONS]` واستبدال الاختبار الدائري بجدول `SPEC_INVARIANTS` مستقل من `T100` §7 | `packages/authz/src/templates.ts`, `packages/authz/test/catalog-matrix.test.ts` | `packages/authz/test/catalog-matrix.test.ts` |
| **H2** | إزالة `targetRoleTemplates` من عقد `/v1/authz/explain`، وجلب عضويات الهدف من DB تحت RLS (`404` لغير العضو) مع MFA/step-up مغلق افتراضياً وتسجيل تدقيق للاستعلام العابر للمستخدم | `packages/contracts/src/index.ts`, `apps/api/src/controllers/authz.controller.ts`, `apps/api/openapi.json` | `apps/api/test/authz.int.test.ts` |
| **H3** | تصحيح أذون `documents.controller.ts` إلى `reports.export.export`/`reports.list.list` و`files.controller.ts` إلى `hub.import.create` | `apps/api/src/controllers/documents.controller.ts`, `apps/api/src/controllers/files.controller.ts` | `apps/api/test/authz.int.test.ts` |
| **H4** | إغلاق الخطوة 2 افتراضياً إذا غابت `enabledModules`/`entitlements` أو لم تشمل الوحدة، وتحميل الاستحقاقات ومفاتيح الإيقاف من PostgreSQL | `packages/authz/src/engine.ts`, `apps/api/src/auth/tenant-entitlements.ts`, `apps/api/src/auth/session.guard.ts` | `packages/authz/test/security-hardening.test.ts`, `apps/api/test/authz.int.test.ts` |
| **M1** | إزالة `tenancy.identity_document.view_full` من `RT-21` وتطبيق `FR-01` على `RT-21` في `buildFieldMask()` | `packages/authz/src/templates.ts`, `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts` |
| **M2** | اشتراط `delegatorHasSensitiveRole === true` مع حمل المفوَّض لقالب `RT-17` في تفويض الاعتماد المالي | `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts` |
| **M3** | اشتراط دور فعّال ضمن `RT-02/04/05/13/14` مع تطابق النطاق `scopeMatchesResource` للوصول الطارئ | `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts` |
| **M4** | توسيع `RoutePolicyOptions` لدعم `scopeParam` و`targetUserParam` و`resourceState` وتمريرها من `AuthzGuard` | `apps/api/src/auth/authz.decorator.ts`, `apps/api/src/auth/authz.guard.ts` | `apps/api/test/authz.unit.test.ts`, `apps/api/test/authz.int.test.ts` |
| **M5** | إضافة اختبارات سلبية للنطاقات الأوسع (`broader_scope`) للأقسام `C/P/L/D/S` | `packages/authz/test/catalog-matrix.test.ts` | `packages/authz/test/catalog-matrix.test.ts` |
| **L1** | متابعة فحص باقي إسنادات الدور عند فشل قيد `supportGrant` بدلاً من الرجوع المبكر | `packages/authz/src/engine.ts` | `packages/authz/test/security-hardening.test.ts` |
| **L2** | إلزام `validUntil` وتعميم قيد `ESC-1` على أنماط `permission` و`resource` و`all_writes` في `validateExplicitDeny()` | `packages/authz/src/policy-validators.ts` | `packages/authz/test/security-hardening.test.ts` |

## 5. ما هو مؤجّل صراحةً للشريحة التالية من `MS-01`
- تم إنجاز فرض الرفض المغلق لـ MFA ورفع التحقق واختبارات التكامل على PostgreSQL لنقاط `/v1/authz/*` بالكامل في هذه المعالجة.
- يظل مؤجلاً للشريحة التالية (`MS-01` Slice 2 — IAM/BFF): تدفقات تفعيل والتحقق من **TOTP MFA (`NFR-SEC-02`)** و**رفع التحقق (`15m`)**، وجلسة BFF والنطاق الفرعي للمستأجر، و**تهيئة المستأجر (`FS-TEN-01`)**، و**`F1` لوثائق الهوية عبر الفروع**، و**وصول الدعم (`FS-TRU-06`)**، و**سلسلة بصمات التدقيق (`prev_hash`)**.
