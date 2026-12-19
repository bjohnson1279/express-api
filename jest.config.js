module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/src', '<rootDir>/tests'],
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.d.ts'],
  moduleFileExtensions: ['ts', 'js'],
  // pdfkit >= 0.21 loads ESM-only dependencies (fontkit and friends) that
  // Jest's CommonJS runtime cannot require on Node < 24.9. Tests use pdfkit's
  // self-contained CJS bundle instead; production still loads pdfkit normally.
  moduleNameMapper: {
    '^pdfkit$': '<rootDir>/node_modules/pdfkit/js/pdfkit.standalone.js',
  },
  coverageReporters: ['text', 'text-summary', 'lcovonly'],
  coverageThreshold: {
    global: {
      lines: 98,
      statements: 98,
      functions: 98,
      branches: 85,
    },
  },
  testTimeout: 30000,
};
