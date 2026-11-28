/** @type {import('jest').Config} */
// Unit-test config for a standalone Open Mercato app.
// Integration tests run through Playwright (`yarn test:integration:ephemeral`)
// and are excluded here.
// `create-mercato-app` skips `__tests__`/`__integration__` while copying the
// template, so a freshly scaffolded app owns no test files until you write one.
module.exports = {
  testEnvironment: 'node',
  testTimeout: 30000,
  passWithNoTests: true,
  rootDir: '.',
  roots: ['<rootDir>/src'],
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx', 'json'],
  moduleNameMapper: {
    '^@/\\.mercato/(.*)$': '<rootDir>/.mercato/$1',
    '^@/(.*)$': '<rootDir>/src/$1',
    '^#generated/(.*)$': '<rootDir>/.mercato/generated/$1',
  },
  // `@open-mercato/shared/lib/commands` pulls in ESM-only MikroORM, whose
  // `import.meta.resolve` cannot be parsed as CommonJS. The local transformer
  // strips those usages before delegating to ts-jest; without it every command,
  // entity, or data-engine test fails to load.
  transform: {
    '^.+\\.(t|j)sx?$': [
      '<rootDir>/scripts/jest-mikroorm-transformer.cjs',
      {
        tsconfig: {
          jsx: 'react-jsx',
          module: 'commonjs',
          moduleResolution: 'node',
          esModuleInterop: true,
          allowJs: true,
          isolatedModules: true,
          // Entities declare explicit `type` on every column, so reflected `design:type`
          // metadata is unused; emitting it adds unreachable `: Object` fallback branches
          // that make 100% branch coverage impossible.
          emitDecoratorMetadata: false,
        },
        diagnostics: false,
      },
    ],
  },
  transformIgnorePatterns: ['/node_modules/(?!(@open-mercato|@mikro-orm|@tanstack/react-table|@tanstack/table-core|@tanstack/react-store|@tanstack/store)/)'],
  // Coverage gate: 100% on custom business logic only (commands, services, validators,
  // helpers/pure functions in src/modules/**/{commands,services,lib,data/validators}).
  // Boilerplate, generated files, configs, migrations, and pure UI/JSX are not gated.
  collectCoverageFrom: [
    'src/modules/*/commands/**/*.ts',
    'src/modules/*/services/**/*.ts',
    'src/modules/*/lib/**/*.ts',
    'src/modules/*/data/validators.ts',
    '!src/**/*.d.ts',
    '!src/**/__tests__/**',
    '!src/**/*.generated.ts',
    '!src/**/migrations/**',
    '!src/modules/example/**',
    '!src/modules/example_customers_sync/**',
    '!src/modules/agent_examples/**',
    '!src/modules/ratelimit_probe/**',
  ],
  coverageDirectory: '<rootDir>/coverage',
  coverageReporters: ['text-summary', 'json-summary', 'lcov'],
  coverageThreshold: {
    global: { statements: 100, branches: 100, functions: 100, lines: 100 },
  },
  testPathIgnorePatterns: ['/node_modules/', '/.next/', '/.mercato/', '/.ai/qa/'],
}
