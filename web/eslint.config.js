import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Ref: TASK-0004 / .harness/standards/js-ts.md——strict、禁 any、禁 var
export default tseslint.config(
  {
    ignores: ['dist/**', 'node_modules/**', 'src/types/generated/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
      eqeqeq: ['error', 'always'],
      'prefer-const': 'error',
    },
  },
);
