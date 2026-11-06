import { defineConfig } from 'vitest/config';

// Compiled tests in dist/ (after a local build) must not run; manual/ holds proofs that need Docker
export default defineConfig({
  test: { exclude: ['dist/**', 'node_modules/**', 'manual/**'] },
});
