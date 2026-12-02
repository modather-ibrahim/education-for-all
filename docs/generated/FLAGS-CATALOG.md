<!-- GENERATED from packages/flags-catalog/catalog/catalog.json — do not edit by hand. Run `pnpm --filter @pc/flags-catalog docs`. -->
# كتالوج المفاتيح والإعدادات (`C-04`) — الإصدار 2026.12.0

**ترتيب الأسبقية:** `platform` ← `country` ← `curriculum` ← `tenant` ← `school`. الطبقات حتى `owner_layer` تحسم القيمة الأساس، والطبقات الأدنى منها **تُضيّق فقط** وفق `merge`.

| `merge` | المعنى |
|---|---|
| `locked` | لا تضبطه إلا الطبقات حتى المالك؛ ما دونها مرفوض |
| `override` | الأقرب حتى المالك يغلب؛ ما دونه مرفوض |
| `min` | ما دون المالك يقبل الأصغر فقط (الأصغر أشد) |
| `max` | ما دون المالك يقبل الأكبر فقط (الأكبر أشد) |
| `intersection` | قائمة سماح: الطلب ∩ المسموح، ويُستبعد غير المسموح ويُسجَّل |
| `union` | مجموعة إلزامية: يضيف ما دون المالك ولا يحذف |

## المفاتيح (128)

| المفتاح | النوع | القيمة | الافتراضي | المالك | `merge` | العائلة | ملاحظة الافتراضي | المصادر |
|---|---|---|---|---|---|---|---|---|
| `academic.admission_age` | `compliance` | json | — | `country` | `locked` |  | جدول الجهة المؤرخ | T099 |
| `academic.grading_window` | `preference` | integer [business_days_after_term] | `5` | `school` | `override` |  | نهاية الفترة + 5 أيام عمل | T099 |
| `academic.late_policy` | `ceiling` | integer [percent_per_day] | `0` | `country` | `min` (↓ أشد) |  | مسموح بلا خصم | T099 |
| `academic.national_subjects` | `compliance` | string_list | — | `country` | `union` |  | من الملف | T099، T139 |
| `academic.promotion_rules` | `compliance` | json | — | `country` | `locked` |  | من الملف | T099 |
| `academic.ranking` | `preference` | boolean | `false` | `school` | `override` |  | مفعل في المنهج السوداني، ومعطل افتراضاً في غيره | T139، DEC-056 |
| `academic.report_card.hold_reasons` | `compliance` | string_list | — | `country` | `union` |  | قائمة الملف | T098، T099 |
| `academic.report_card.required_items` | `preference` | string_list | `["comments","grades"]` | `school` | `override` |  | التعليقات والدرجات | T099 |
| `academic.track_rules` | `compliance` | json | — | `country` | `locked` |  | من الملف | T099 |
| `admissions.offer.deadline` | `preference` | integer [days] | `14` | `school` | `override` |  | 14 يوماً | T099 |
| `admissions.waitlist.order` | `preference` | string_list | `["siblings","staff","date"]` | `school` | `override` |  | الإخوة ثم الموظفون ثم التاريخ | T099 |
| `ai.barrier.mode` | `compliance` | enum(none/pseudonymised) | `"none"` | `country` | `locked` |  | `none` | T143 |
| `ai.exam_context` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | ممنوع | T099، T143 |
| `ai.platform.enabled` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | مفعل للمنصة، **معطل لكل مستأجر** | T096، T101، T143، TRACEABILITY |
| `ai.stage.ceiling` | `ceiling` | integer [stage] | `2` | `country` | `min` (↓ أشد) |  | `UAE`/`KSA`: المرحلة 2؛ `SD`: الأشد | T099، T139، T143 |
| `ai.stage1.data_quality` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage1.<feature>` | **معطل** | T143 |
| `ai.stage1.help_assistant` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage1.<feature>` | **معطل** | T143 |
| `ai.stage1.plan_draft` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage1.<feature>` | **معطل** | T143 |
| `ai.stage1.question_gen` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage1.<feature>` | **معطل** | T095، T139، T143 |
| `ai.stage1.translate_announcement` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage1.<feature>` | **معطل** | T143 |
| `ai.stage2.nl_query` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage2.<feature>` | **معطل** | T109، T143 |
| `ai.stage2.report_comments` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage2.<feature>` | **معطل** | T143 |
| `ai.stage2.timetable_suggest` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `ai.stage2.<feature>` | **معطل** | T143 |
| `ai.stage3.early_warning` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | **معطل** | T143 |
| `ai.stage4.admissions_support` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | **معطل** | T143 |
| `ai.stage4.grading_assist` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | **معطل** | T143 |
| `ai.stage4.student_tutor` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | **معطل** | T143 |
| `ai.students.block` | `compliance` | json | — | `country` | `locked` |  | `UAE`: دون 13 أو دون الصف 7 | T099، T143 |
| `analytics.min_cell_size` | `compliance` | integer [count] | `5` | `country` | `max` (↑ أشد) |  | 5 | T098، T099، T142 |
| `api.public` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل (`R3`) | T096، T101، TRACEABILITY |
| `attendance.policy` | `preference` | json | — | `school` | `override` |  | بحسب المدرسة | T095، T096، T098، T100، TRACEABILITY |
| `attendance.policy.excuse_window` | `ceiling` | integer [school_days] | `3` | `country` | `min` (↓ أشد) |  | 3 أيام دراسية | T099 |
| `attendance.policy.late_conversion` | `preference` | boolean | `false` | `school` | `override` |  | معطل | T099 |
| `attendance.policy.lock_after` | `ceiling` | integer [hours_after_day_end] | `0` | `country` | `min` (↓ أشد) |  | نهاية اليوم الدراسي | T099 |
| `attendance.policy.mode` | `preference` | enum(per_period/daily) | `"per_period"` | `school` | `override` |  | لكل حصة | T099 |
| `attendance.policy.notify` | `preference` | enum(same_day_after_first_period/end_of_day/off) | `"same_day_after_first_period"` | `school` | `override` |  | اليوم نفسه بعد الحصة الأولى | T099 |
| `attendance.policy.thresholds` | `compliance` | json | — | `country` | `locked` |  | من الملف | T099 |
| `attendance.policy.unrecorded_alert` | `preference` | integer [minutes] | `30` | `school` | `override` |  | 30 دقيقة بعد الحصة | T099 |
| `attendance.policy.virtual_presence` | `preference` | enum(off/suggest/on) | `"suggest"` | `school` | `override` |  | اقتراح (`SD/ONLINE` مفعل) | T099 |
| `auth.child.login_mode` | `compliance` | enum(school_code/password/sso) | `"school_code"` | `country` | `locked` |  | رمز المدرسة لـ`SB-1..2` | T099 |
| `auth.mfa.required_roles` | `compliance` | string_list | `["administration","finance","safeguarding","clinic"]` | `country` | `union` |  | الإدارة والمالية والحماية والعيادة | T099 |
| `auth.national_id.ksa` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل (`R2`) | T101 |
| `auth.national_id.uae` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل (`R2`) | T101 |
| `auth.provisioning` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل | T101 |
| `auth.session.idle` | `ceiling` | integer [minutes] | `480` | `country` | `min` (↓ أشد) |  | 30 دقيقة للحساس، و8 ساعات لغيره | T099 |
| `auth.sso` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل حتى الإعداد | T096، T101، TRACEABILITY |
| `auth.sso.sync_max_lag` | `ceiling` | integer [minutes] | `60` | `country` | `min` (↓ أشد) |  | 60 دقيقة | T099 |
| `auth.step_up.window` | `ceiling` | integer [minutes] | `15` | `country` | `min` (↓ أشد) |  | 15 دقيقة | T099، T100 |
| `authz.custom_roles` | `entitlement` | boolean | `true` | `tenant` | `min` (↓ أشد) |  | مفعل | T096، T100، TRACEABILITY |
| `behaviour.family_sharing` | `preference` | enum(on_decision/always/never) | `"on_decision"` | `school` | `override` |  | بقرار المشاركة | T099 |
| `behaviour.thresholds` | `preference` | json | — | `school` | `override` |  | بحسب المدرسة | T099 |
| `calendar.feeds` | `entitlement` | boolean | `true` | `tenant` | `min` (↓ أشد) |  | مفعل | T101 |
| `channels.email` | `entitlement` | boolean | `true` | `tenant` | `min` (↓ أشد) | `channels.<name>` | مفعل | T101 |
| `channels.push` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `channels.<name>` | `R2` | T101 |
| `channels.sms` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `channels.<name>` | معطل حتى تسجيل المرسل | T101 |
| `channels.sms.marketing` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) | `channels.<name>.marketing` | **معطل** | T139 |
| `client.mobile` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | `R2` | T096، TRACEABILITY |
| `commercial.packages` | `ceiling` | string_list | — | `country` | `intersection` |  | من الملف | T139 |
| `compliance.consent.uae` | `compliance` | boolean | `true` | `country` | `max` (↑ أشد) | `compliance.consent.<market>` | مفعل | T139 |
| `curriculum.profile` | `ceiling` | string_list | — | `country` | `intersection` |  | لكل فرع | T096، T098، T099، T108، TRACEABILITY |
| `einvoice.mode.b2c` | `compliance` | enum(off/reporting/clearance) | — | `country` | `locked` |  | `UAE`: معطل؛ `KSA`: إبلاغ | T099، T101، T139 |
| `einvoice.provider` | `entitlement` | enum(asp/direct) | `"asp"` | `tenant` | `override` |  | `asp` (يضبط لكل مستأجر) | T097، T101 |
| `exchange.esis` | `entitlement` | enum(off/files/api) | `"files"` | `tenant` | `override` | `exchange.<authority>` | `files` (`UAE`) | T101 |
| `exchange.noor.mode` | `entitlement` | enum(off/files/api) | `"files"` | `tenant` | `override` |  | `files` (`KSA`) | T097، T099، T101، T139 |
| `family.contract.required` | `compliance` | boolean | `false` | `country` | `max` (↑ أشد) |  | أبوظبي: مفعل | T099 |
| `family.contract.signature_level` | `compliance` | enum(e_consent/e_signature/qualified_signature) | `"e_consent"` | `country` | `locked` |  | موافقة إلكترونية | T099 |
| `family.device_mode` | `preference` | boolean | `true` | `school` | `override` |  | مفعل (النواة): تبديل سريع بين الأبناء برمز لكل طفل وعزل التخزين | T139، DEC-056 |
| `family.guardianship` | `entitlement` | boolean | `true` | `tenant` | `min` (↓ أشد) |  | مفعل (نواة) | T096، TRACEABILITY |
| `family.messaging.guardian_visibility` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | معطل | T100 |
| `family.messaging.safeguarding_review` | `compliance` | boolean | `true` | `country` | `max` (↑ أشد) |  | مفعل بسياسة معلنة | T099 |
| `family.unified_view` | `preference` | boolean | `true` | `school` | `override` |  | مفعل | T095، T096، TRACEABILITY |
| `finance.allocation.order` | `preference` | enum(oldest_due_first/proportional) | `"oldest_due_first"` | `school` | `override` |  | الأقدم استحقاقاً أولاً | T099 |
| `finance.bank_transfer_proof` | `ceiling` | boolean | `false` | `country` | `min` (↓ أشد) |  | معطل؛ مفعل في ملفي السودان مع مطابقة كشف الحساب | T139، DEC-056 |
| `finance.discount.cap` | `ceiling` | integer [percent] | `50` | `country` | `min` (↓ أشد) |  | 50% من البند | T099 |
| `finance.discount.sibling_order` | `preference` | enum(highest_fee_first/lowest_fee_first) | `"highest_fee_first"` | `school` | `override` |  | الأعلى رسوماً أولاً | T099 |
| `finance.discount.stacking` | `preference` | enum(sequential/additive/best_only) | `"sequential"` | `school` | `override` |  | تتابعي | T099 |
| `finance.invoicing.mode` | `preference` | enum(on_plan_start/per_instalment) | `"on_plan_start"` | `school` | `override` |  | فاتورة عند بدء الخطة بجدول استحقاق | T099 |
| `finance.late_fee` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | **معطل** | T099 |
| `finance.multi_currency` | `ceiling` | boolean | `false` | `country` | `min` (↓ أشد) |  | معطل؛ مفعل في ملفي السودان بجدول أسعار المدرسة | T139، DEC-056 |
| `finance.proration.unit` | `preference` | enum(day/week/month) | `"month"` | `school` | `override` |  | شهر | T099 |
| `finance.refund_policy` | `ceiling` | json | — | `country` | `locked` |  | سياسة المدرسة تحت حد الجهة | T099 |
| `grading.mastery.method` | `preference` | enum(most_recent/highest/mean/decaying_average) | `"most_recent"` | `school` | `override` |  | الأحدث | T099 |
| `grading.missing.policy` | `preference` | enum(show_missing_not_counted/count_as_zero) | `"show_missing_not_counted"` | `school` | `override` |  | يظهر ناقصاً ولا يحسب | T099 |
| `grading.scheme` | `preference` | json | — | `school` | `override` |  | بحسب المنهج | T096، T098، TRACEABILITY |
| `health.guardian_notify` | `preference` | enum(immediate_for_emergency/daily_digest) | `"immediate_for_emergency"` | `school` | `override` |  | فوري للطارئ | T099 |
| `hosting.cross_region_dr` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | **معطل** | T139 |
| `identity.name.required_scripts` | `compliance` | string_list | — | `country` | `union` |  | `KSA`: العربي إلزامي؛ `UAE`: أحدهما | T099 |
| `integration.lti` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل | T101 |
| `integration.meetings` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل | T096، T098، T101، TRACEABILITY |
| `integration.oneroster` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل | T101 |
| `locale.calendars` | `preference` | string_list | `["gregorian"]` | `school` | `override` |  | من الملف | T098، T139 |
| `market.code` | `compliance` | enum(UAE/KSA/SD) | — | `country` | `locked` |  | `UAE` / `KSA` / `SD` | T139 |
| `module.admissions` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، TRACEABILITY |
| `module.behaviour` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، TRACEABILITY |
| `module.finance` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T095، T096، T139، TRACEABILITY |
| `module.formative` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، T098، TRACEABILITY |
| `module.forms` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، TRACEABILITY |
| `module.planning` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، T098، TRACEABILITY |
| `module.quiz` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، T098، T101، TRACEABILITY |
| `module.timetable` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، TRACEABILITY |
| `module.transport` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | بحسب الباقة (`T139` §7) | T096، TRACEABILITY |
| `notify.quiet_hours` | `preference` | json | `{"from":"20:00","to":"07:00"}` | `school` | `override` |  | 20:00–07:00 بتوقيت الفرع | T099 |
| `offline.staff_write` | `ceiling` | boolean | `true` | `country` | `min` (↓ أشد) |  | مفعل في النواة؛ أي طبقة أدنى تستطيع تعطيله فقط (TADR-13) | T139، DEC-056، TADR-13 |
| `payments.bank_reconciliation` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) |  | معطل | T101 |
| `payments.fee_announcement_lead_days` | `compliance` | integer [days] | — | `country` | `max` (↑ أشد) |  | `KSA`: 180 | T099 |
| `payments.fee_change_approval` | `compliance` | json | — | `country` | `locked` |  | بحسب الجهة | T099 |
| `payments.pdc.reminder_days` | `compliance` | integer [days] | `3` | `country` | `locked` |  | 3 | T099 |
| `payments.provider.direct_debit` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `payments.provider.<name>` | معطل | T101 |
| `payments.provider.installments` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `payments.provider.<name>` | معطل | T101 |
| `payments.provider.sadad` | `entitlement` | boolean | `false` | `tenant` | `min` (↓ أشد) | `payments.provider.<name>` | معطل حتى العقد | T101 |
| `payments.rails` | `compliance` | string_list | — | `country` | `intersection` |  | من الملف | T139 |
| `privacy.breach.authority_hours` | `compliance` | integer [hours] | — | `country` | `min` (↓ أشد) |  | `KSA`: 72 | T099، T139 |
| `privacy.dsr.clock_pause_on_verification` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | `false` | T099 |
| `privacy.dsr.deadline` | `compliance` | integer [days] | `30` | `country` | `min` (↓ أشد) |  | 30 يوماً | T099 |
| `privacy.enhanced_consent_age` | `compliance` | integer [years] | — | `country` | `max` (↑ أشد) |  | `UAE`: 13 | T099 |
| `privacy.majority_age` | `compliance` | integer [years] | `18` | `country` | `max` (↑ أشد) |  | 18 | T098، T099، T100 |
| `registry.age_grade.warning_band` | `preference` | integer [years] | `1` | `school` | `override` |  | ± سنة | T099 |
| `registry.coguardian.contact_visibility` | `compliance` | enum(hidden/visible) | `"hidden"` | `country` | `locked` |  | `hidden` | T099 |
| `registry.student.min_guardians` | `compliance` | integer [count] | `1` | `country` | `max` (↑ أشد) |  | 1 | T099 |
| `safeguarding.referral_deadline` | `compliance` | integer [hours] | — | `country` | `min` (↓ أشد) |  | من الملف | T099 |
| `sync.reverse_path` | `ops` | enum(off/on) | `"off"` | `platform` | `locked` |  | off — لا يُفعَّل إلا بقرار مستقل | TADR-13 |
| `tax.education.citizen_relief` | `compliance` | json | — | `country` | `locked` |  | `KSA`: من الملف | T099، T139 |
| `tax.education.tuition.rate` | `compliance` | json | — | `country` | `locked` |  | من الملف | T139 |
| `tenant.region` | `ops` | json | — | `platform` | `locked` |  | بحسب العقد | T095، T096، TRACEABILITY |
| `transport.tracking` | `compliance` | boolean | `false` | `country` | `min` (↓ أشد) |  | **معطل** | T099، T100 |
| `trust.guardian.assurance.consent` | `compliance` | enum(GAL-1/GAL-2/GAL-3) | — | `country` | `locked` | `trust.guardian.assurance.<operation>` | `KSA`: `GAL-2` | T099 |
| `trust.support_access.max_hours` | `ceiling` | integer [hours] | `72` | `country` | `min` (↓ أشد) |  | 72 | T099 |
| `ui.widgets` | `preference` | json | — | `school` | `override` |  | بحسب قالب الدور | T096، T109، TRACEABILITY |

## العائلات النجمية (12)

| النمط | المعامل | النوع | الافتراضي | المالك | `merge` | الأعضاء المسجّلون |
|---|---|---|---|---|---|---|
| `ai.stage1.<feature>` | `feature` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | `data_quality`، `help_assistant`، `plan_draft`، `question_gen`، `translate_announcement` |
| `ai.stage2.<feature>` | `feature` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | `nl_query`، `report_comments`، `timetable_suggest` |
| `channels.<name>` | `name` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | `email`، `push`، `sms` |
| `channels.<name>.marketing` | `name` | `compliance` | `false` | `country` | `min` (↓ أشد) | `sms` |
| `compliance.consent.<market>` | `market` | `compliance` | `true` | `country` | `max` (↑ أشد) | `uae` |
| `compliance.retention.<market>` | `market` | `compliance` | — | `country` | `locked` | — |
| `exchange.<authority>` | `authority` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | `esis` |
| `integration.erp.<name>` | `name` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | — |
| `module.inspection.<framework>` | `framework` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | — |
| `payments.provider.<name>` | `name` | `entitlement` | `false` | `tenant` | `min` (↓ أشد) | `direct_debit`، `installments`، `sadad` |
| `tax.<market>` | `market` | `compliance` | — | `country` | `locked` | — |
| `trust.guardian.assurance.<operation>` | `operation` | `compliance` | — | `country` | `locked` | `consent` |
