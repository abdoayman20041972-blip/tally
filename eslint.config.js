import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default tseslint.config(
  // supabase/functions بتشتغل على Deno (Deno.serve وnpm: specifiers)، مش جزء من
  // باندل المتصفح. تنسيقها بيتحقق بـprettier زي أي ملف تاني.
  {
    ignores: [
      'dist',
      'coverage',
      'node_modules',
      'dev-dist',
      'supabase/functions',
      'scripts/backups',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module' },
    plugins: { 'react-hooks': reactHooks, 'react-refresh': reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      // الأرقام العربية ممنوعة في كود الواجهة (خطة 1): التحويل بيحصل في الدومين.
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/[٠-٩۰-۹]/]',
          message: 'ممنوع رقم عربي في الكود. استخدم 0-9.',
        },
        {
          selector: 'TemplateElement[value.raw=/[٠-٩۰-۹]/]',
          message: 'ممنوع رقم عربي في نص قالب (template literal). استخدم 0-9.',
        },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: {
        Buffer: 'readonly',
        console: 'readonly',
        process: 'readonly',
        window: 'readonly',
        document: 'readonly',
      },
    },
  },
);
