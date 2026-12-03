# MS-01 · الشريحة 2 (`feat/ms-01-iam-bff`) — ملخص هندسي للمراجعة الباردة المستقلة (Claude Code)

- **الفرع:** `feat/ms-01-iam-bff` (مُتفرّع من `main` بعد دمج الشريحة 1 عند الوسم `ms-01-s1-authz`، ولم يُدمج في `main`).
- **البيانات:** اصطناعية فقط (`ACTIVE-DECISIONS.md` §1).
- **فصل الوكلاء الثلاثة (Three-Agent Separation):**
  1. **الوكيل 1 (الاختبارات أولاً — `tests-first-author`، معزول):** كتب 20 اختباراً جديداً أولاً قبل التنفيذ في `packages/authz/test/ms01-s2-safety.test.ts` (4 اختبارات)، و`packages/db/test/audit-chain.int.test.ts` (7 اختبارات على PostgreSQL)، و`apps/api/test/iam-bff.int.test.ts` (9 اختبارات على Docker تشمل `profile: 'cell'` و`profile: 'test'`).
  2. **الوكيل 2 (المنفّذ — Gemini Neon):** طبّق الهجرة `0004_ms01_iam_audit_chain.sql` وطبقة الهوية وBFF و`F1` و`FS-TRU-06` وسلسلة التدقيق وحكم `F4` وإغلاق متابعة `F1` من R3، مع التزام بوابات التصليب الأمني الخمس في `.claude/skills/tdd-spec-workflow/SKILL.md`.
  3. **الوكيل 3 (المراجع البارد — Claude Code):** يُسلَّم إليه هذا الفرع للمراجعة الباردة المستقلة قبل الدمج إلى `main`.

## 1. ما أُنجز في هذه الشريحة
| المكون | المضمون | المسار |
|---|---|---|
| بوابات التصليب الخمس | تضمين القواعد الخمس الإلزامية قبل التسليم في سير العمل (`b70a022`) | `.claude/skills/tdd-spec-workflow/SKILL.md` |
| الهجرة `0004` + RLS | جداول `core_iam` (`mfa_factors`, `session_security`, `user_revocations`) لـ`auth_role` فقط، ودليل المستأجرين الخالي من PII (`tenant_directory` + RLS قراءة فقط)، وحقول `status`/`assurance_level` في `memberships`، وجدولا `identity_documents` و`support_access_grants` بـ`FORCE RLS`، و`audit_chain_heads` + مشغّل `app.audit_log_chain_hash()` | `packages/db/migrations/0004_ms01_iam_audit_chain.sql`, `packages/db/src/schema/` |
| سلسلة بصمات التدقيق (`NFR-AUD-01..06`) | تسلسل إلحاقي بلا فجوات (`seq`، `prev_hash`، `row_hash` `SHA-256`) مقفول صفّياً لكل مستأجر، والتحقق بـ`verifyAuditChain(tx)` المرتّب بـ`core_audit.audit_log.seq` | `packages/db/src/audit-chain.ts` |
| تهيئة المستأجر (`FS-TEN-01`) | `provisionTenant()` يتحقق من إقامة الدولة/الإقليم (`TenantRegionNotPermittedError`) وينشئ المستأجر والدليل الخالي من PII والمدرسة والعضوية وقيد التدقيق والحدث الصادر `tenant.module_enabled` | `packages/db/src/admin/provision-tenant.ts` |
| قاعدة السلامة الأساسية `F4` (`T139` §7.1) و`RT-03` | إتاحة `wellbeing.safeguarding.create` و`wellbeing.health.view_alert` دون باقة `wellbeing` مع بقاء مفاتيح الإيقاف `ops.kill.*` فعّالة؛ وإضافة `iam.account.suspend` لـ`RT-03` وفق `FS-IAM-02` | `packages/authz/src/engine.ts`, `packages/authz/src/templates.ts` |
| منفذ الهوية و`TOTP`/`Step-Up`/الخمول/الإبطال | توليد وتحقق `RFC 6238 TOTP` وتشفير `AES-256-GCM`، ومنع خفض `step-up` إلى كلمة المرور عند تفعيل `TOTP`، وإغلاق `/sign-up` بغض النظر عن حالة الأحرف والترميز، وتعليق الحساب والإبطال الفوري في الطلب التالي (`AC-004`)، ومهل الخمول (`30m` للحساس / `8h` لغيره) | `apps/api/src/auth/totp.ts`, `apps/api/src/auth/better-auth.adapter.ts`, `apps/api/src/controllers/iam.controller.ts` |
| حل المستأجر عبر BFF وإغلاق `F1` من R3 | حل المستأجر عبر النطاق الفرعي في `cell`/`demo` وحظر `x-tenant-id` الخام خارج `test` وربط الجلسة بالمستأجر في `SessionGuard`؛ وفحص الأهلية عبر **جميع** نطاقات إسنادات العضو المرتّبة حتمياً لإغلاق متابعة `F1` من R3 | `packages/db/src/client.ts`, `apps/api/src/auth/session.guard.ts`, `apps/api/src/auth/authz.guard.ts`, `apps/api/src/auth/resource-policy.loader.ts` |
| `GAL-0..3` ووثائق الهوية `F1` ومنح الدعم `FS-TRU-06` | ترقية مستوى توثيق الولي (`GAL-0..3`)؛ وتخزين وثائق الهوية مشفّرةً بنطاق الفرع مع عرض مقنّع/كامل والعبور الحمائي (`RT-13` + MFA + Step-Up + سبب + تدقيق)؛ ومنح الدعم المؤقتة (`<=72h`، بلا `wellbeing`) وسجلها وإبطالها الفوري | `apps/api/src/controllers/identity-documents.controller.ts`, `apps/api/src/controllers/trust.controller.ts`, `packages/contracts/src/index.ts`, `packages/i18n/messages/` |

## 2. نتائج الفحوص الآلية (بعد آخر تعديل شيفرة)
- `pnpm.cmd -r run build` و`pnpm.cmd -r run typecheck`: **نجح** (`12/12` حزمة عمل).
- `pnpm.cmd lint`: **نظيف** (صفر أخطاء، صفر تحذيرات).
- `pnpm.cmd guard:all`: **9/9 حراس خضراء** (تشمل `guard:boundaries` على **172** وحدة / **448** اعتماداً، و`guard:openapi` لـ`OpenAPI 3.1`، و`guard:i18n` بعد تحديث القفل الذهبي، و`guard:authz-routes` العودي على **9** متحكمات).
- `pnpm.cmd -r run test` (الوحدة): **103/103 اختبار ناجح**:
  - `@pc/authz`: **72/72** (`ms01-s2-safety` **4/4**، و`security-hardening` **11/11**، و`explain-whatif` **7/7**، و`azt-scenarios` **45/45**، و`catalog-matrix` **5/5** شاملةً `8,010` خلية).
  - `@pc/api` (unit): **7/7**.
  - `@pc/flags-catalog`: **11/11**، `profiles`: **6/6**، `@pc/i18n`: **3/3**، `@pc/worker`: **4/4**.
- `pnpm.cmd -r --workspace-concurrency=1 run test:integration` (على حاويات **Docker PostgreSQL 18** حقيقية): **61/61 اختبار تكامل ناجح**:
  - `@pc/db`: **29/29** (`audit-chain.int.test.ts` **7/7**، و`outbox-relay` **5/5**، و`rls` **9/9**، و`numbering-operations` **8/8** — مع `checkDatabaseSecurity() === []`).
  - `@pc/api`: **31/31** (`iam-bff.int.test.ts` **9/9**، و`authz.int.test.ts` **7/7**، و`api.int.test.ts` **15/15**).
  - `@pc/worker`: **1/1** (`worker.int.test.ts`).

## 3. ما هو خارج هذه الشريحة صراحةً
- محوّلات الدخول الموحّد السحابية (`OIDC` / `SAML 2.0` / `SCIM`، و`UAE PASS` / `نفاذ`) المؤجلة للإصدار السحابي (`T109 FS-IAM-03` / `R2`).
- واجهات المستخدم وبوابة السجل والاستيراد (`MS-02`).
