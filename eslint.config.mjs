import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'
import prettierConfig from 'eslint-config-prettier'

export default tseslint.config(
  { ignores: ['out/**', 'dist/**', 'node_modules/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...pluginVue.configs['flat/recommended'],
  {
    files: ['**/*.vue'],
    languageOptions: { parserOptions: { parser: tseslint.parser } }
  },
  {
    languageOptions: {
      globals: { ...globals.node, ...globals.browser }
    },
    rules: {
      // 组件名在双窗口 hash 路由架构下不适用多词约束
      'vue/multi-word-component-names': 'off',
      // 允许以 _ 前缀显式声明「有意未使用」的参数/变量
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }
      ]
    }
  },
  // 排版规则归 Prettier，ESLint 只保留正确性/安全类规则，避免两套格式化互相打架。
  // 必须放在最后：前面的 flat/recommended 会把这里关掉的规则重新打开。
  prettierConfig
)
