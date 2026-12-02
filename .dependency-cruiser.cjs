/**
 * Module boundaries enforced in CI (MS-00 §5, T110 §3.3 NFR-MNT-01). Any violation fails the build.
 * @type {import('dependency-cruiser').IConfiguration}
 */
const NM = 'node_modules/';
const TESTS = '(^|/)test/|\\.test\\.ts$';

module.exports = {
  forbidden: [
    {
      name: 'raw-db-client-only-in-packages-db',
      comment: 'Only packages/db may import a raw database driver; everyone else uses withTenant() from @pc/db.',
      severity: 'error',
      from: { pathNot: '^packages/db/' },
      to: { path: [`${NM}(pg|pg-pool|postgres|drizzle-orm/node-postgres)/`, '^(pg|pg-pool|postgres|drizzle-orm/node-postgres)$'] },
    },
    {
      name: 'identity-only-through-auth-adapter',
      comment: 'better-auth and the core_iam pool are reachable only from the Auth port adapter (TADR-11).',
      severity: 'error',
      from: { pathNot: '^apps/api/src/auth/better-auth\\.adapter\\.ts$' },
      to: { path: [`${NM}better-auth/`, '^packages/db/src/iam\\.ts$'] },
    },
    {
      name: 'db-admin-only-in-tooling-and-tests',
      comment: '@pc/db/admin (raw clients, bootstrap, migrations) is for installers, CI and tests only.',
      severity: 'error',
      from: { path: '^(apps|packages|profiles)/', pathNot: [`${TESTS}`, '^packages/db/src/admin/', '^packages/testkit/'] },
      to: { path: '^packages/db/src/admin/' },
    },
    {
      name: 'no-validation-decorators',
      comment: 'Contracts are Zod-only (nestjs-zod); class-validator/class-transformer are banned.',
      severity: 'error',
      from: {},
      to: { path: `${NM}(class-validator|class-transformer)/` },
    },
    {
      name: 'apps-do-not-import-apps',
      severity: 'error',
      from: { path: '^apps/([^/]+)/' },
      to: { path: '^apps/', pathNot: '^apps/$1/' },
    },
    {
      name: 'packages-do-not-import-apps',
      severity: 'error',
      from: { path: '^(packages|profiles)/' },
      to: { path: '^apps/' },
    },
    {
      name: 'domain-packages-stay-pure',
      comment: 'Catalog, profiles, contracts, i18n and ports carry no infrastructure (no DB, no queue, no browser).',
      severity: 'error',
      from: { path: '^(packages/(flags-catalog|contracts|i18n|ports|ui|authz)|profiles)/src/' },
      to: { path: ['^packages/db/', `${NM}(pg-boss|playwright|better-auth|@nestjs)/`] },
    },
    {
      name: 'web-is-browser-only',
      severity: 'error',
      from: { path: '^apps/web/src/' },
      to: { path: ['^packages/(db|testkit)/', '^profiles/', `${NM}(pg-boss|playwright|better-auth|@nestjs|fastify)/`] },
    },
    {
      name: 'not-to-unresolvable',
      comment: 'Every import must resolve (catches undeclared dependencies).',
      severity: 'error',
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: 'no-circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(dist|coverage|\\.turbo)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.base.json' },
    enhancedResolveOptions: {
      conditionNames: ['@pc/source', 'import', 'types', 'default'],
      exportsFields: ['exports'],
      extensions: ['.ts', '.tsx', '.js', '.mjs', '.json'],
      mainFields: ['module', 'main', 'types'],
    },
    combinedDependencies: true,
    preserveSymlinks: false,
  },
};
