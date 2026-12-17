import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'supabase/functions/**', 'supabase/.temp/**'] },
  js.configs.recommended,
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
];
