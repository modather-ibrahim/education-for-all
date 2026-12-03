export * from './types.js';
export { RESOURCES, PERMISSIONS, isKnownPermission, getPermission } from './catalog.js';
export { ROLE_TEMPLATES, getRoleTemplate, resolveTemplateId, roleNamesForTemplates } from './templates.js';
export { evaluate } from './engine.js';
export { explain, simulateWhatIf } from './explain.js';
export { validateExplicitDeny, validateCustomRole } from './policy-validators.js';
