import { describe, expect, it } from 'vitest';
import { ROLE_TEMPLATES, resolveTemplateId, roleNamesForTemplates } from '../src/index.js';

describe('roleNamesForTemplates (F-M4: SQL filters must match resolveTemplateId exactly)', () => {
  it('returns template ids and every alias for the administrator templates', () => {
    const names = roleNamesForTemplates(['RT-01', 'RT-02']);
    expect(names).toEqual(expect.arrayContaining(['RT-01', 'RT-02', 'tenant_admin', 'school_admin']));
  });

  it('agrees with resolveTemplateId in both directions for every template', () => {
    const candidates = new Set<string>(ROLE_TEMPLATES.flatMap((t) => roleNamesForTemplates([t.id])));
    for (const template of ROLE_TEMPLATES) {
      const names = roleNamesForTemplates([template.id]);
      // every returned name resolves to the template …
      for (const name of names) expect(resolveTemplateId(name)).toBe(template.id);
      // … and every known name that resolves to the template is returned
      for (const name of candidates) {
        if (resolveTemplateId(name) === template.id) expect(names).toContain(name);
      }
    }
  });

  it('returns nothing extra for an empty request', () => {
    expect(roleNamesForTemplates([])).toEqual([]);
  });
});
