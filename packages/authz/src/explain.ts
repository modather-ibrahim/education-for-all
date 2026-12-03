import { getPermission, isKnownPermission } from './catalog.js';
import { evaluate } from './engine.js';
import { getRoleTemplate } from './templates.js';
import type {
  AuthzRequest,
  ExplainResult,
  WhatIfInput,
  WhatIfResult,
} from './types.js';

const REASON_MESSAGES: Readonly<Record<string, { readonly ar: string; readonly en: string }>> = {
  ALLOW: { ar: 'مسموح بتنفيذ العملية ضمن النطاق المعتمد.', en: 'Action permitted within authorized scope.' },
  TENANT_MISMATCH_404: { ar: 'المورد خارج نطاق المستأجر.', en: 'Resource is outside tenant boundary.' },
  TENANT_CONTEXT_INVALID: { ar: 'سياق المستأجر غير صالح أو مفقود.', en: 'Tenant context is missing or invalid.' },
  SESSION_OR_ACCOUNT_REVOKED: { ar: 'الجلسة أو الحساب معلّق أو ملغى.', en: 'Session or account is suspended or revoked.' },
  UNKNOWN_PERMISSION: { ar: 'الصلاحية غير معروفة في الكتالوج المغلق.', en: 'Permission is not in the closed catalog.' },
  KILL_SWITCH_ACTIVE: { ar: 'الميزة معطّلة بمفتاح الإيقاف التشغيلي.', en: 'Feature disabled by operator kill switch.' },
  MODULE_DISABLED: { ar: 'الوحدة غير مفعّلة لهذا المستأجر.', en: 'Module is disabled for this tenant.' },
  MODULE_NOT_ENTITLED: { ar: 'الوحدة غير مشمولة في استحقاق المستأجر.', en: 'Module is not entitled for this tenant.' },
  DEFAULT_DENY_NO_GRANT: { ar: 'مرفوض افتراضياً لعدم وجود إسناد أو علاقة حية سارية في النطاق المطلوب.', en: 'Denied by default: no active role assignment or live relationship covers this scope.' },
  MFA_REQUIRED: { ar: 'يلزم التحقق المتعدد (MFA) لهذا الدور الحساس.', en: 'Multi-factor authentication (MFA) is required for this sensitive role.' },
  STEP_UP_REQUIRED: { ar: 'يلزم رفع التحقق حديثاً قبل تنفيذ هذا الإجراء.', en: 'Recent step-up verification is required for this action.' },
  VAULT_PURPOSE_REQUIRED: { ar: 'الوصول إلى الخزنة يتطلب غرضاً معلناً وموثقاً.', en: 'Vault access requires an explicit documented purpose.' },
  VAULT_FORBIDDEN_ON_CHANNEL: { ar: 'لا يُسمح بالوصول إلى الخزنة عبر هذه القناة.', en: 'Vault access is forbidden on this channel.' },
  UNPUBLISHED_RESOURCE: { ar: 'المورد لم يُنشر بعد لجمهور الأسرة أو الطالب.', en: 'Resource has not been published yet.' },
  SUPPORT_ACCESS_DENIED: { ar: 'وصول الدعم غير معتمد أو منتهي الصلاحية.', en: 'Support access is unapproved or expired.' },
  OUT_OF_SCOPE_404: { ar: 'المورد خارج نطاق الدور المعتمد.', en: 'Resource is outside the authorized role scope.' },
  SOD_CREATOR_UNVERIFIED: { ar: 'تعذر التحقق من منشئ المورد لتطبيق قاعدة فصل الواجبات.', en: 'Resource creator could not be verified server-side for separation of duties.' },
};

export function explain(req: AuthzRequest, _viewerIsAdmin = true): ExplainResult {
  const decision = evaluate(req, { trace: true });
  const perm = isKnownPermission(req.action) ? getPermission(req.action) : undefined;
  const vaultRedacted = Boolean(perm?.isVault || req.resource.isVault);

  let adminAr: string;
  let adminEn: string;

  if (vaultRedacted && !decision.allowed) {
    adminAr = `مقيد بسياسة خزنة حساسة (${decision.primaryReasonCode}).`;
    adminEn = `Restricted by sensitive vault policy (${decision.primaryReasonCode}).`;
  } else if (decision.matchedDeny) {
    adminAr = `مرفوض بسبب منع صريح (${decision.matchedDeny.reasonCode}) في النطاق ${decision.matchedDeny.scope}.`;
    adminEn = `Denied by explicit block (${decision.matchedDeny.reasonCode}) within scope ${decision.matchedDeny.scope}.`;
  } else {
    const msg = REASON_MESSAGES[decision.primaryReasonCode] ?? {
      ar: `النتيجة: ${decision.primaryReasonCode}.`,
      en: `Outcome: ${decision.primaryReasonCode}.`,
    };
    adminAr = `${msg.ar} [${decision.primaryReasonCode}]`;
    adminEn = `${msg.en} [${decision.primaryReasonCode}]`;
  }

  const userMessage = decision.allowed
    ? { ar: 'يمكنك الوصول إلى هذا القسم.', en: 'You have access to this action.' }
    : {
        ar: 'لا تملك صلاحية لهذا القسم؛ تواصل مع إدارة المدرسة إذا كنت تحتاج الوصول.',
        en: 'You do not have permission for this section; contact your school administrator if needed.',
      };

  return {
    decision,
    adminSummary: { ar: adminAr, en: adminEn },
    userMessage,
    vaultRedacted,
    auditRequired: true,
  };
}

export function simulateWhatIf(input: WhatIfInput): WhatIfResult {
  const currentSet = new Set(input.currentPermissions);
  const proposedSet = new Set(input.proposedPermissions);
  const actorSet = new Set(input.actorPermissions);

  const gained = [...proposedSet].filter((p) => !currentSet.has(p));
  const lost = [...currentSet].filter((p) => !proposedSet.has(p));

  const guaranteeViolations: string[] = [];
  const dependencyViolations: string[] = [];
  const escalationViolations: string[] = [];

  const tpl = input.baseTemplateId ? getRoleTemplate(input.baseTemplateId) : undefined;
  let hasSensitiveChange = false;

  for (const permId of input.proposedPermissions) {
    if (!isKnownPermission(permId)) {
      guaranteeViolations.push(`unknown_permission:${permId}`);
      continue;
    }
    const perm = getPermission(permId)!;
    if (perm.sensitivity !== 'standard') hasSensitiveChange = true;
    if (!actorSet.has(permId)) {
      escalationViolations.push(`esc1_not_held_by_actor:${permId}`);
    }
    for (const dep of perm.dependsOn) {
      if (!proposedSet.has(dep)) {
        dependencyViolations.push(`pa02_missing_dependency:${permId}->${dep}`);
      }
    }
    if (tpl) {
      const ng = tpl.neverGrants;
      if (ng.noVault && perm.isVault) guaranteeViolations.push(`never_grants_vault:${permId}`);
      if (ng.noTenantData && input.scope !== 'PLATFORM') guaranteeViolations.push(`never_grants_tenant:${permId}`);
      if (ng.forbiddenPermissions?.includes(permId)) guaranteeViolations.push(`never_grants_perm:${permId}`);
      if (ng.forbiddenModules?.includes(perm.module)) guaranteeViolations.push(`never_grants_module:${permId}`);
      if (ng.forbiddenActions?.includes(perm.action)) guaranteeViolations.push(`never_grants_action:${permId}`);
    }
  }

  const affectedUserCount = input.affectedUsers.filter((u) =>
    u.currentAssignments.some((a) => a.scope === input.scope || a.roleId.includes('custom') || a.roleId === input.proposedRoleName),
  ).length;

  const requiresApproval =
    hasSensitiveChange || guaranteeViolations.length > 0 || escalationViolations.length > 0;

  return {
    affectedUserCount: affectedUserCount > 0 ? affectedUserCount : input.affectedUsers.length,
    gained,
    lost,
    guaranteeViolations,
    dependencyViolations,
    escalationViolations,
    requiresApproval,
    summary: {
      ar: `سيؤثر التعديل المقترح على ${affectedUserCount} مستخدمين: +${gained.length} صلاحية مضافة، -${lost.length} صلاحية مسحوبة.`,
      en: `Proposed change affects ${affectedUserCount} users: +${gained.length} gained, -${lost.length} lost.`,
    },
  };
}
