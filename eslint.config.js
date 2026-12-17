import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/',
      'coverage/',
      'node_modules/',
      'playwright-report/',
      'test-results/',
      'dev-dist/',
      '.specify/',
      '.claude/',
      'specs/',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  {
    // Il dominio è fatto solo di funzioni pure (costituzione, principi III e V).
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/data/**', '**/sync/**', '**/ui/**', '**/app/**'],
              message: 'Il dominio non importa altri strati.',
            },
            {
              group: ['dexie', 'dexie-*', 'react', 'react-*'],
              message: 'Il dominio non usa I/O né UI.',
            },
          ],
        },
      ],
    },
  },
);
