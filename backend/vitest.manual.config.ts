import { defineConfig } from 'vitest/config';

// Manual proofs that need Docker or other outside tools. Not part of `npm test`:
//   npx vitest run --config vitest.manual.config.ts
export default defineConfig({
  test: { include: ['manual/**/*.proof.ts'], testTimeout: 180000, hookTimeout: 180000 },
});
