# MS-00 · السباق 1 — ملخص هندسي للمراجعة المستقلة واعتماد المالك

- **الفرع:** `feat/ms-00-sprint-1` (لم يُدمج في `main`). **البيانات:** اصطناعية فقط.
- **حلقة `OL`:** الاختبارات من المواصفة ← التنفيذ داخل حدود الوحدات ← كل الفحوص خضراء ← **توقف هنا للمراجعة الباردة ثم اعتماد المالك**.
- **تمس هذه الدفعة الهوية والتخويل (العزل)**، فتلزمها مراجعة باردة مستقلة قبل الدمج (`MS-00-SPRINT1-CHECKLIST` §5).

## 1. نتيجة الفحوص (محلياً على Windows 11 + Docker، PostgreSQL 18 في حاويات حقيقية)
| الطبقة | النتيجة | الأمر |
|---|---|---|
| TypeScript الصارم | 11/11 حزمة | `pnpm typecheck` |
| Lint (منطقية CSS، منع التحميل الديناميكي، منع `pg`/`class-validator`) | نظيف | `pnpm lint` |
| اختبارات الوحدة | catalog 11، profiles 6، i18n 3، worker 4 | `pnpm test` |
| اختبارات التكامل (Testcontainers) | db **22**، api **15**، worker **1** = **38** | `pnpm test:integration` |
| الحراس | static، boundaries، catalog، i18n، secrets، licenses، OpenAPI، Mermaid (34 مخططاً) — كلها خضراء | `pnpm guard:all` |
| **ثمانية رفضات موثقة** | **8/8** | `pnpm guard:prove` ← `docs/generated/GUARD-REJECTIONS.md` |
| **`lan` بقطع كامل للإنترنت** | **PASS** | `bash deploy/lan/run-egress-test.sh` |
| `demo` على PostgreSQL وحده | صحي (صورتان فقط: التطبيق و`postgres:18`) | `docker compose -f deploy/docker-compose.demo.yml … up --wait` |

> **لم يُشغَّل** ملف `.github/workflows/ci.yml` على GitHub (لا مستودع بعيد)؛ شُغِّلت خطواته نفسها محلياً.
> إيداعان وسيطان (`ea9d990`، `54568d3`) دخلا بأخطاء أنواع في ملفات اختبار/عامل صُحِّحت في الإيداعات اللاحقة؛ **رأس الفرع نظيف**.

## 2. مطابقة النطاق النهائي (البنود 1–5)
| البند | المُنجز | الدليل |
|---|---|---|
| 1. الهيكل والأدوات | `pnpm` + Turborepo + TS strict + `.gitattributes` (LF)؛ `apps/{api,web,worker}`، `packages/{ports,db,contracts,flags-catalog,i18n,ui,testkit}`، `profiles/`، `deploy/` | `apps/web/README.md` (أدنى متصفح 111/16.4/128)، `tools/eslint-plugin-logical`، `.dependency-cruiser.cjs` |
| 1. العامل | `pg-boss` + Playwright بخطّي IBM Plex Sans Arabic وNoto Naskh Arabic مضمّنين من `@fontsource` (لا CDN)، تزامن 1 في `lan` و2 سحابياً، تدوير المتصفح كل 25 | `apps/worker/test/pdf.unit.test.ts` |
| 2. القاعدة والعزل | Drizzle فوق `pg`، هجرات SQL صريحة لـRLS/FORCE و`ar_normalize()` (IMMUTABLE) و`pg_trgm`، حظر `drizzle-kit push`، الأدوار، `app.require_tenant()`، `withTenant`، الصادر والمرحّل، العدّاد | `packages/db/migrations/0000..0003`، `packages/db/test/*` |
| 3. الكتالوج | `catalog.json` مصدر وحيد (128 مفتاحاً + 12 عائلة نجمية)، `owner_layer` و`merge` و`direction`، الأسبقية `الدولة ← المنهج ← المستأجر ← المدرسة` | `packages/flags-catalog`، `docs/generated/FLAGS-CATALOG.md` |
| 4. `TADR-13` | §6 الضوابط السبعة النهائية | `docs/TADR-13-Offline-and-LAN.md` §6 |
| 5. الاختبارات الإلزامية | كلها منفّذة وخضراء (الجدول التالي) | — |

| الاختبار الإلزامي | الموضع |
|---|---|
| فشل صريح عند غياب السياق **حتى على جدول فارغ** | `packages/db/test/rls.int.test.ts` |
| فحص CI يمنع `BYPASSRLS` (ويُثبت الفشل بدور دخيل) | `rls.int.test.ts` + `node packages/db/dist/admin/cli.js check` (يعمل أيضاً داخل حاوية التثبيت) |
| تعاقب مستأجرين على الاتصال نفسه | `rls.int.test.ts` (`max: 1`، نفس `pg_backend_pid`) |
| مهمتا `pg-boss` لمستأجرين على اتصال مُعاد استخدامه | `outbox-relay.int.test.ts` |
| تعطّل المرحّل قبل `COMMIT` (استثناء + قتل الاتصال فعلياً) دون نشر مزدوج، والصادر إلحاقي (`xmin` لم يتغير، و`PT409` حتى للمالك) | `outbox-relay.int.test.ts` |
| مدرسة بمنهج سوداني في خلية إماراتية | `profiles/test/profiles.test.ts` + تكامل كامل عبر القاعدة في `apps/api/test/api.int.test.ts` |
| رفع ملف حقيقي (`@fastify/multipart`) وOpenAPI 3.1 صحيح (مُتحقَّق بمدقق 3.1) | `apps/api/test/api.int.test.ts` |
| `lan` بلا إنترنت: دخول + شهادة PDF عربية بـPlaywright | `deploy/lan/run-egress-test.sh` |
| من القائمة: 100 إصدار متوازٍ بلا فجوة، التراجع لا يترك صادراً، العملية مرتين = أثر واحد | `numbering-operations.int.test.ts`، `outbox-relay.int.test.ts` |

## 3. قرارات تحتاج نظر المراجع والمالك
1. **إصدارات المكدّس:** NestJS **11** (لا 12) وTypeScript **5.9** (لا 7): `nestjs-zod` 5 يدعم Nest ≤ 11، و`typescript-eslint` يدعم TS < 6.1. الباقي أحدث الإصدارات.
2. **اكتشاف في PostgreSQL:** سياسة `(select app.require_tenant())` وحدها **تعتمد على الخطة**: على جدول فارغ بمسح تسلسلي لا تُقيَّم فتُعيد صفر صفوف بلا خطأ (وبمسح فهرس ترفع الخطأ). لذلك الاستدعاء الصريح في `withTenant` **ضروري لا تجميلي**؛ والاختبار يُثبّت السلوكين.
3. **السياسات لأدوار صريحة لا لـ`PUBLIC`:** `tenant_isolation` لـ`app_role` و`migrator_role`، و`relay_all` لـ`outbox_relay`؛ لأن السياسات المتسامحة تُجمع بـ`OR` وكان تقييم `require_tenant()` سيرفع الخطأ للمرحّل. أي دور بلا سياسة يرى **لا شيء**.
4. **دور خامس `jobs_worker`:** مستهلك `pg-boss` (لا يلمس جداول المستأجرين)، بينما عمل المستأجر في العامل يمر بـ`withTenant` على مجمّع `app_role`. **و`app_role` بلا أي صلاحية على `pgboss.*`**: النشر المزدوج ممتنع بنيوياً لا اتفاقاً.
5. **حجز المرحّل:** بـ`INSERT … ON CONFLICT DO NOTHING` في `outbox_deliveries` لا بـ`SELECT … FOR UPDATE` (الذي يتطلب صلاحية `UPDATE` على `outbox` فيكسر الإلحاقية). ومعرّف مهمة `pg-boss` = معرّف حدث الصادر (حماية ثانية من التكرار). ترقيم الصادر لكل مستأجر بعدّاد مقفول بالصف في `outbox_sequences`.
6. **تحديد المستأجر:** `lan` = مستأجر واحد مُعدّ؛ وغيره = ترويسة `x-tenant-id` **ثم التحقق من العضوية تحت RLS** (غير العضو ← 404). النطاق الفرعي لاحقاً. للمراجعة مقابل `T110` §3.4.
7. **دلالات الكتالوج:** الطبقات حتى `owner_layer` تحدد الأساس، وما دونها **يُضيِّق فقط**. أسندتُ `merge` واتجاهه لكل مفتاح (حكم تصميمي)؛ و**ما كان افتراضه نصاً في `T110`** («من الملف») صار `default: null` مع `default_note`. **مطلوب مراجعة المالك** للاتجاهات خاصة.
8. **بيانات الملفات افتراضات:** قيم مثل `finance.bank_transfer_proof=false` و`finance.multi_currency=false` في ملف الإمارات بأساس `DESIGN`، وقيم السودان `OWNER/ASSUMPTION`؛ لا شيء منها `verified`.
9. **محوّل التخزين المحلي** في `@pc/ports/local-storage` (للإبقاء على قائمة الحزم كما حُددت).
10. **التراخيص للمراجعة (غير مانعة):** `MPL-2.0` (lightningcss عبر Tailwind)، و`BlueOak-1.0.0`، و`PSF-2.0`، و`Unlicense`. قائمة السماح = `T110` §9 حرفياً.
11. **بيانات التزيين:** `tsx` لا يُصدر بيانات المزخرفات، فيُبنى حارس OpenAPI من مخرجات `tsc`، وتستعمل Vitest محوّل Oxc بـ`emitDecoratorMetadata`؛ واختبار 422 يُثبت أن تحقق Zod يعمل فعلاً.

## 4. خارج هذا السباق (صراحةً)
- سلسلة بصمات التدقيق (`prev_hash`) والتثبيت غير القابل للحذف.
- طبقة `BFF` ومحرك التخويل (`MS-01`)، وملف `cell` (`MS-08`).
- في `lan`: الوكيل العكسي المواجه لشبكة المدرسة (الشبكة `internal` لا تنشر منافذ؛ الجهاز الحقيقي يحتاج وكيلاً + جدار حماية يمنع الخروج)، وأرشفة WAL، وNUT، وTPM، وتوقيع الترخيص وربط بصمة الجذر به، وحزمة التحديث عبر USB.
- طابور المتصفح والتشفير ونافذة 72 ساعة (`MS-04`).
- **حماية فرع `main`** إعداد في GitHub يطبّقه المالك (الخط + المراجعة الباردة + دمج المالك).

## 5. إعادة الإنتاج
```bash
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm typecheck && pnpm lint && pnpm guard:all
pnpm test && pnpm test:integration          # يتطلب Docker
pnpm guard:prove                            # الرفضات الثمانية
bash deploy/lan/run-egress-test.sh          # بناء الصورة وتشغيل lan بلا إنترنت
```
