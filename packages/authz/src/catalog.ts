import type { PermissionDefinition, PermissionId, ScopeCode, SensitivityLevel, SodRule } from './types.js';

interface ResourceSpec {
  readonly resource: string;
  readonly actions: readonly string[];
  readonly scopes: readonly ScopeCode[];
  readonly sensitivity?: SensitivityLevel;
  readonly vaultActions?: readonly string[];
  readonly stepUpActions?: readonly string[];
  readonly sod?: Readonly<Record<string, readonly SodRule[]>>;
  readonly dependsOn?: Readonly<Record<string, readonly PermissionId[]>>;
}

const ALL_HIER: readonly ScopeCode[] = ['T', 'C', 'P', 'L', 'D', 'S'];
const WRITE_ACTIONS = new Set([
  'create',
  'edit',
  'archive',
  'publish',
  'approve',
  'export',
  'configure',
  'assign',
  'delegate',
  'override',
  'amend_published',
  'hold',
  'manage',
  'verify',
  'restrict',
  'suspend',
  'reset_mfa',
  'revoke',
  'merge',
  'change_lifecycle',
  'edit_others',
  'emergency_access',
]);

const ACTION_LABELS: Readonly<Record<string, { readonly ar: string; readonly en: string }>> = {
  view: { ar: 'عرض', en: 'View' },
  list: { ar: 'قائمة وبحث', en: 'List' },
  create: { ar: 'إنشاء', en: 'Create' },
  edit: { ar: 'تعديل', en: 'Edit' },
  archive: { ar: 'أرشفة', en: 'Archive' },
  publish: { ar: 'نشر', en: 'Publish' },
  approve: { ar: 'اعتماد', en: 'Approve' },
  export: { ar: 'تصدير', en: 'Export' },
  configure: { ar: 'ضبط الإعدادات', en: 'Configure' },
  assign: { ar: 'إسناد', en: 'Assign' },
  delegate: { ar: 'تفويض', en: 'Delegate' },
  override: { ar: 'تجاوز باستثناء', en: 'Override' },
  merge: { ar: 'دمج', en: 'Merge' },
  change_lifecycle: { ar: 'تغيير الحالة', en: 'Change Lifecycle' },
  manage: { ar: 'إدارة', en: 'Manage' },
  verify: { ar: 'تحقق وتوثيق', en: 'Verify' },
  restrict: { ar: 'تقييد', en: 'Restrict' },
  view_masked: { ar: 'عرض مقنّع', en: 'View Masked' },
  view_full: { ar: 'عرض كامل', en: 'View Full' },
  suspend: { ar: 'تعليق', en: 'Suspend' },
  reset_mfa: { ar: 'إعادة ضبط التحقق المتعدد', en: 'Reset MFA' },
  revoke: { ar: 'إبطال', en: 'Revoke' },
  amend_published: { ar: 'تعديل منشور', en: 'Amend Published' },
  hold: { ar: 'حجب', en: 'Hold' },
  view_others: { ar: 'عرض سجلات الآخرين', en: 'View Others' },
  edit_others: { ar: 'تعديل سجلات الآخرين', en: 'Edit Others' },
  view_alert: { ar: 'عرض الأثر فقط', en: 'View Alert Only' },
  view_effect: { ar: 'عرض الأثر فقط', en: 'View Effect Only' },
  emergency_access: { ar: 'وصول طارئ', en: 'Emergency Access' },
};

/** Exact 105 resources and 267 permissions from T100 §6.1–§6.7. */
const RESOURCE_SPECS: readonly ResourceSpec[] = [
  // §6.1 Core (36 resources)
  { resource: 'tenancy.tenant', actions: ['view', 'configure'], scopes: ['T'], stepUpActions: ['configure'] },
  { resource: 'tenancy.campus', actions: ['view', 'configure'], scopes: ['T', 'C'] },
  { resource: 'tenancy.structure', actions: ['view', 'create', 'edit', 'archive'], scopes: ['T', 'C'] },
  { resource: 'tenancy.person', actions: ['view', 'list', 'create', 'edit', 'export', 'merge'], scopes: [...ALL_HIER, 'K', 'M', 'G', 'O'], stepUpActions: ['merge'] },
  { resource: 'tenancy.student', actions: ['view', 'list', 'create', 'edit', 'change_lifecycle', 'export'], scopes: [...ALL_HIER, 'K', 'Q', 'M', 'G', 'O'] },
  { resource: 'tenancy.guardianship', actions: ['view', 'manage', 'verify', 'restrict'], scopes: ['C', 'G'], sensitivity: 'sensitive' },
  { resource: 'tenancy.identity_document', actions: ['view_masked', 'view_full', 'manage'], scopes: ['T', 'C', 'O'], sensitivity: 'sensitive', stepUpActions: ['view_full'] },
  { resource: 'tenancy.custom_field', actions: ['configure', 'view', 'edit'], scopes: ['T', 'C'] },
  { resource: 'tenancy.household', actions: ['view', 'manage'], scopes: ['C', 'G'] },
  { resource: 'iam.account', actions: ['view', 'create', 'edit', 'suspend', 'reset_mfa'], scopes: ['T', 'C'], sensitivity: 'sensitive', stepUpActions: ['suspend', 'reset_mfa'] },
  { resource: 'iam.session', actions: ['view', 'revoke'], scopes: ['T', 'C', 'O'], sensitivity: 'sensitive' },
  { resource: 'iam.sso', actions: ['configure'], scopes: ['T'], sensitivity: 'sensitive', stepUpActions: ['configure'] },
  { resource: 'authz.role', actions: ['view', 'create', 'edit', 'archive'], scopes: ['T', 'C'], sensitivity: 'sensitive', stepUpActions: ['create', 'edit', 'archive'] },
  { resource: 'authz.assignment', actions: ['view', 'assign', 'archive'], scopes: ['T', 'C', 'P', 'L', 'D'], sensitivity: 'sensitive', stepUpActions: ['assign', 'archive'], sod: { assign: ['SOD-4'] } },
  { resource: 'authz.deny', actions: ['view', 'create', 'archive'], scopes: ALL_HIER, sensitivity: 'sensitive', stepUpActions: ['create', 'archive'] },
  { resource: 'authz.explain', actions: ['view'], scopes: ['T', 'C'], sensitivity: 'sensitive' },
  { resource: 'authz.simulate', actions: ['view'], scopes: ['T', 'C'], sensitivity: 'sensitive' },
  { resource: 'authz.delegation', actions: ['create', 'archive'], scopes: ['O'], sensitivity: 'sensitive' },
  { resource: 'config.settings', actions: ['view', 'configure'], scopes: ['T', 'C', 'O'] },
  { resource: 'config.flags', actions: ['view', 'configure'], scopes: ['T', 'C'], stepUpActions: ['configure'] },
  { resource: 'config.profile', actions: ['view'], scopes: ['PLATFORM', 'T', 'C'] },
  { resource: 'trust.consent', actions: ['view', 'create', 'export'], scopes: ['T', 'C', 'G', 'O'], sensitivity: 'sensitive' },
  { resource: 'trust.dsr', actions: ['view', 'edit', 'approve'], scopes: ['T'], sensitivity: 'sensitive' },
  { resource: 'trust.incident', actions: ['create', 'view', 'edit', 'approve'], scopes: ['T', 'C'], sensitivity: 'sensitive' },
  { resource: 'trust.retention', actions: ['view', 'configure', 'override'], scopes: ['PLATFORM', 'T'], sensitivity: 'sensitive' },
  { resource: 'trust.processor', actions: ['view', 'configure'], scopes: ['T'], sensitivity: 'sensitive' },
  { resource: 'trust.audit', actions: ['view', 'export'], scopes: ['T', 'C'], sensitivity: 'sensitive', stepUpActions: ['export'] },
  { resource: 'trust.dpia', actions: ['view', 'edit', 'approve'], scopes: ['T'], sensitivity: 'sensitive' },
  { resource: 'trust.support_access', actions: ['approve', 'archive'], scopes: ['T', 'C'], sensitivity: 'sensitive', stepUpActions: ['approve'] },
  { resource: 'notify.template', actions: ['view', 'edit'], scopes: ['T', 'C'] },
  { resource: 'reports.list', actions: ['list'], scopes: ['T', 'C', 'P', 'L', 'D', 'S', 'K', 'M', 'G', 'O'] },
  { resource: 'reports.export', actions: ['export'], scopes: ['T', 'C', 'P', 'L', 'D', 'S', 'K', 'M'] },
  { resource: 'reports.definition', actions: ['create', 'edit', 'assign'], scopes: ['T', 'C', 'O'] },
  { resource: 'calendar.school_calendar', actions: ['view', 'edit'], scopes: ['C'] },
  { resource: 'workflow.definition', actions: ['configure'], scopes: ['T', 'C'] },
  { resource: 'workflow.task', actions: ['view', 'approve'], scopes: ['T', 'C', 'O'], sod: { approve: ['SOD-1', 'SOD-2', 'SOD-3'] } },

  // §6.2 Academic (17 resources)
  { resource: 'academic.subject', actions: ['view', 'configure'], scopes: ['C'] },
  { resource: 'academic.course', actions: ['view', 'create', 'edit', 'archive'], scopes: ['C', 'D', 'K'] },
  { resource: 'academic.staffing', actions: ['view', 'assign'], scopes: ['C', 'D'] },
  { resource: 'academic.course_enrollment', actions: ['view', 'assign'], scopes: ['C', 'L', 'K'] },
  { resource: 'academic.content', actions: ['view', 'create', 'edit', 'publish'], scopes: ['C', 'D', 'K', 'G', 'O'] },
  { resource: 'academic.assignment', actions: ['view', 'create', 'edit', 'publish'], scopes: ['D', 'K', 'G', 'O'] },
  { resource: 'academic.submission', actions: ['create', 'view', 'edit'], scopes: ['K', 'G', 'O'] },
  { resource: 'academic.grade', actions: ['view', 'create', 'publish', 'amend_published', 'export'], scopes: ['C', 'D', 'K', 'M', 'G', 'O'] },
  { resource: 'academic.gradebook', actions: ['configure'], scopes: ['D', 'K'] },
  { resource: 'academic.grading_scheme', actions: ['configure'], scopes: ['C'] },
  { resource: 'academic.report_card', actions: ['view', 'edit', 'approve', 'publish', 'hold', 'override'], scopes: ['C', 'P', 'D', 'S', 'M', 'G', 'O'], sod: { approve: ['SOD-5'] } },
  { resource: 'academic.promotion', actions: ['create', 'approve'], scopes: ['C', 'P'] },
  { resource: 'academic.quiz', actions: ['view', 'create', 'publish', 'edit'], scopes: ['D', 'K', 'O'] },
  { resource: 'academic.question_bank', actions: ['view', 'edit', 'assign'], scopes: ['C', 'D', 'K'] },
  { resource: 'academic.mastery', actions: ['view', 'create'], scopes: ['D', 'K', 'G', 'O'] },
  { resource: 'academic.plan', actions: ['view', 'create', 'approve'], scopes: ['C', 'D', 'K'] },
  { resource: 'academic.virtual_session', actions: ['create', 'view'], scopes: ['K', 'O'] },

  // §6.3 Attendance & Timetable (6 resources)
  { resource: 'attendance.timetable', actions: ['view', 'edit', 'publish'], scopes: ['C', 'K', 'G', 'O'] },
  { resource: 'attendance.substitution', actions: ['view', 'assign'], scopes: ['C', 'P'] },
  { resource: 'attendance.register', actions: ['view', 'create', 'override'], scopes: ['C', 'S', 'K', 'Q'] },
  { resource: 'attendance.excuse', actions: ['create', 'view', 'approve'], scopes: ['C', 'S', 'G'], sod: { approve: ['SOD-1', 'SOD-3'] } },
  { resource: 'attendance.policy', actions: ['configure'], scopes: ['C'] },
  { resource: 'attendance.report', actions: ['list', 'export'], scopes: ['C', 'P', 'S', 'K', 'M'] },

  // §6.4 Family, Messaging & Admissions (11 resources)
  { resource: 'family.announcement', actions: ['view', 'create', 'publish'], scopes: ['C', 'P', 'L', 'S', 'K'] },
  { resource: 'family.message', actions: ['create', 'view'], scopes: ['T', 'C', 'D', 'K', 'M', 'N', 'G', 'O'] },
  { resource: 'family.message_review', actions: ['view'], scopes: ['C'], sensitivity: 'sensitive', stepUpActions: ['view'] },
  { resource: 'family.form', actions: ['create', 'assign', 'view', 'export'], scopes: ['C', 'S', 'K', 'G'] },
  { resource: 'family.contract', actions: ['configure', 'assign', 'view'], scopes: ['C', 'G'] },
  { resource: 'family.conference', actions: ['configure', 'create'], scopes: ['K', 'G'] },
  { resource: 'admissions.cycle', actions: ['configure'], scopes: ['C'] },
  { resource: 'admissions.inquiry', actions: ['view', 'edit'], scopes: ['C'] },
  { resource: 'admissions.application', actions: ['create', 'view', 'edit', 'approve'], scopes: ['C', 'A'], sod: { approve: ['SOD-1'] } },
  { resource: 'admissions.offer', actions: ['create', 'view'], scopes: ['C', 'A'] },
  { resource: 'admissions.withdrawal', actions: ['create', 'view', 'approve'], scopes: ['C', 'G'] },

  // §6.5 Wellbeing & Vault (6 resources)
  {
    resource: 'wellbeing.behaviour',
    actions: ['create', 'view', 'view_others', 'edit_others', 'publish', 'configure'],
    scopes: ['C', 'P', 'D', 'K', 'Q', 'M', 'G'],
    dependsOn: { edit_others: ['wellbeing.behaviour.view_others'] },
  },
  { resource: 'wellbeing.points', actions: ['create', 'view'], scopes: ['C', 'K', 'G', 'O'] },
  {
    resource: 'wellbeing.health',
    actions: ['view_alert', 'view', 'create', 'edit', 'emergency_access'],
    scopes: ['C', 'K', 'Q', 'S', 'M', 'G'],
    sensitivity: 'vault',
    vaultActions: ['view', 'create', 'edit', 'emergency_access'],
    stepUpActions: ['view', 'create', 'edit'],
  },
  {
    resource: 'wellbeing.safeguarding',
    actions: ['create', 'view', 'edit', 'assign', 'approve'],
    scopes: ['C', 'N'],
    sensitivity: 'vault',
    vaultActions: ['view', 'edit', 'assign', 'approve'],
    stepUpActions: ['view', 'edit', 'assign', 'approve'],
  },
  { resource: 'wellbeing.sen', actions: ['view_effect', 'view', 'edit'], scopes: ['K', 'Q', 'D', 'C', 'M', 'G'], sensitivity: 'sensitive' },
  { resource: 'wellbeing.custody', actions: ['edit'], scopes: ['C'], sensitivity: 'vault', vaultActions: ['edit'], stepUpActions: ['edit'] },

  // §6.6 Finance (13 resources)
  { resource: 'finance.fee_schedule', actions: ['view', 'create', 'approve', 'publish'], scopes: ['T', 'C'], sensitivity: 'sensitive', sod: { approve: ['SOD-1'] }, stepUpActions: ['approve'] },
  { resource: 'finance.billing_responsibility', actions: ['view', 'edit'], scopes: ['C', 'A'], sensitivity: 'sensitive' },
  { resource: 'finance.invoice', actions: ['view', 'create', 'publish', 'export'], scopes: ['T', 'C', 'A'], sensitivity: 'sensitive' },
  { resource: 'finance.adjustment', actions: ['create', 'approve'], scopes: ['C'], sensitivity: 'sensitive', sod: { approve: ['SOD-1', 'SOD-2'] }, stepUpActions: ['approve'] },
  { resource: 'finance.discount', actions: ['create', 'approve'], scopes: ['C', 'A'], sensitivity: 'sensitive', sod: { approve: ['SOD-1', 'SOD-3'] }, stepUpActions: ['approve'] },
  { resource: 'finance.payment', actions: ['view', 'create', 'assign', 'approve'], scopes: ['C', 'A'], sensitivity: 'sensitive', stepUpActions: ['approve'] },
  { resource: 'finance.refund', actions: ['create', 'approve', 'publish'], scopes: ['C'], sensitivity: 'sensitive', sod: { approve: ['SOD-1', 'SOD-3'] }, stepUpActions: ['approve'] },
  { resource: 'finance.pdc', actions: ['view', 'edit'], scopes: ['C'], sensitivity: 'sensitive' },
  { resource: 'finance.period', actions: ['edit', 'override'], scopes: ['T', 'C'], sensitivity: 'sensitive', stepUpActions: ['override'] },
  { resource: 'finance.tax_identity', actions: ['view_masked', 'approve'], scopes: ['C'], sensitivity: 'sensitive' },
  { resource: 'finance.statement', actions: ['view'], scopes: ['C', 'A', 'G'], sensitivity: 'sensitive' },
  { resource: 'finance.accounting_mapping', actions: ['edit', 'approve'], scopes: ['T'], sensitivity: 'sensitive', sod: { approve: ['SOD-1'] }, stepUpActions: ['approve'] },
  { resource: 'finance.report', actions: ['list', 'export'], scopes: ['T', 'C'], sensitivity: 'sensitive' },

  // §6.7 GovX, Inspection, Transport, AI & Hub (16 resources)
  { resource: 'govx.exchange', actions: ['view', 'create', 'publish', 'edit'], scopes: ['C'], sensitivity: 'sensitive' },
  { resource: 'govx.code_mapping', actions: ['configure'], scopes: ['T', 'C'] },
  { resource: 'inspection.framework', actions: ['configure'], scopes: ['T', 'C'] },
  { resource: 'inspection.snapshot', actions: ['create', 'approve'], scopes: ['C'] },
  { resource: 'inspection.evidence_pack', actions: ['create', 'assign'], scopes: ['C'] },
  { resource: 'transport.route', actions: ['configure'], scopes: ['C'] },
  { resource: 'transport.assignment', actions: ['view', 'assign'], scopes: ['C', 'G'] },
  { resource: 'transport.tracking', actions: ['view'], scopes: ['C', 'G'] },
  { resource: 'transport.pickup', actions: ['approve'], scopes: ['C', 'G'] },
  { resource: 'ai.feature', actions: ['view', 'configure'], scopes: ['T', 'C', 'K', 'O'] },
  { resource: 'ai.draft', actions: ['view', 'approve'], scopes: ['O'] },
  { resource: 'ai.log', actions: ['view'], scopes: ['T'], sensitivity: 'sensitive' },
  { resource: 'hub.import', actions: ['create', 'approve', 'override'], scopes: ['T', 'C'], sensitivity: 'sensitive' },
  { resource: 'hub.adapter', actions: ['configure', 'view', 'override'], scopes: ['T', 'C'], sensitivity: 'sensitive' },
  { resource: 'hub.api_client', actions: ['approve', 'archive'], scopes: ['T'], sensitivity: 'sensitive', stepUpActions: ['approve'] },
  { resource: 'hub.webhook', actions: ['configure'], scopes: ['T'], sensitivity: 'sensitive' },
];

export const RESOURCES: readonly string[] = Object.freeze(RESOURCE_SPECS.map((s) => s.resource));

const builtPermissions: PermissionDefinition[] = [];
for (const spec of RESOURCE_SPECS) {
  const dot = spec.resource.indexOf('.');
  const mod = spec.resource.slice(0, dot);
  const resName = spec.resource.slice(dot + 1);
  for (const action of spec.actions) {
    const isVault = spec.vaultActions ? spec.vaultActions.includes(action) : false;
    const sensitivity: SensitivityLevel = isVault
      ? 'vault'
      : spec.sensitivity === 'vault'
        ? 'sensitive'
        : (spec.sensitivity ?? 'standard');
    const actionLabel = ACTION_LABELS[action] ?? { ar: action, en: action };
    builtPermissions.push({
      id: `${mod}.${resName}.${action}`,
      module: mod,
      resource: resName,
      action,
      allowedScopes: spec.scopes,
      sensitivity,
      requiresStepUp: spec.stepUpActions?.includes(action) ?? false,
      sodRules: spec.sod?.[action] ?? [],
      dependsOn: spec.dependsOn?.[action] ?? [],
      isWrite: WRITE_ACTIONS.has(action),
      isVault,
      labelAr: `${actionLabel.ar} (${spec.resource})`,
      labelEn: `${actionLabel.en} (${spec.resource})`,
    });
  }
}

export const PERMISSIONS: readonly PermissionDefinition[] = Object.freeze(builtPermissions);
const PERMISSION_MAP = new Map<string, PermissionDefinition>(PERMISSIONS.map((p) => [p.id, p]));

export function isKnownPermission(id: string): id is PermissionId {
  return PERMISSION_MAP.has(id);
}

export function getPermission(id: string): PermissionDefinition | undefined {
  return PERMISSION_MAP.get(id);
}
