import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import logical from './tools/eslint-plugin-logical/index.js';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/.turbo/**', 'specs/**', 'apps/api/openapi.json'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node } },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      // Country adapters and profiles are composed at BUILD time through a typed registry:
      // no runtime dynamic loading of modules anywhere in product code.
      'no-restricted-syntax': [
        'error',
        { selector: 'ImportExpression[source.type!="Literal"]', message: 'Dynamic import() of a computed path is forbidden (use the typed registry).' },
        { selector: 'CallExpression[callee.name="require"]', message: 'require() is forbidden (ESM, static imports only).' },
      ],
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'class-validator', message: 'Validation is Zod-only (nestjs-zod).' },
            { name: 'class-transformer', message: 'Validation is Zod-only (nestjs-zod).' },
            { name: 'pg', message: 'Raw database clients live in packages/db only.' },
            { name: 'postgres', message: 'The driver is node-postgres inside packages/db only.' },
            { name: 'drizzle-orm/node-postgres', message: 'Raw database clients live in packages/db only.' },
          ],
        },
      ],
    },
  },
  {
    files: ['packages/db/src/**/*.ts', 'packages/db/test/**/*.ts', 'packages/db/drizzle.config.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'packages/ui/**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { logical },
    rules: { 'logical/no-physical-classes': 'error' },
  },
  {
    files: ['tools/**/*.{js,mjs}'],
    languageOptions: { globals: { ...globals.node } },
  },
);
