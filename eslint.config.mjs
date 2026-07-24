import nextConfig from 'eslint-config-next'

/** @type {import('eslint').Linter.Config[]} */
export default [
  ...nextConfig,
  {
    rules: {
      // TypeScript - relajar reglas que causan ruido en codebase existente
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': ['warn', {
        argsIgnorePattern: '^_',
        varsIgnorePattern: '^_',
      }],

      // Console - warn (no error) porque Task 2.4 creará logger
      'no-console': 'warn',

      // React
      'react/no-unescaped-entities': 'off',
      'react-hooks/exhaustive-deps': 'warn',
      'react-hooks/purity': 'off', // GSAP callback refs llaman gsap.fromTo() en render
      'react-hooks/set-state-in-effect': 'warn',

      // Import
      'import/no-anonymous-default-export': 'off',

      // General
      'no-unused-vars': 'off', // usar @typescript-eslint version
      'prefer-const': 'warn',
    },
  },
  {
    ignores: [
      'node_modules/',
      '.next/',
      'out/',
      'build/',
      'data/',
      'scripts/',
      'backups/',
      'public/',
      '*.config.js',
      '*.config.mjs',
      'prisma/',
    ],
  },
]
