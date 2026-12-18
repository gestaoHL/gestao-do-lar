import { defineConfig } from 'vitest/config';

// `npm test` não depende de Docker. Os testes de integração rodam com `npm run integracao:testar`.
export default defineConfig({
  test: {
    include: process.env.INTEGRACAO ? ['testes/integracao/**/*.test.js'] : ['src/**/*.test.js'],
    testTimeout: 30000,
    hookTimeout: 60000,
    fileParallelism: false,
  },
});
