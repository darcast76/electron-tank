import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// L'app è pensata per il fuso italiano: i test girano sempre in Europe/Rome.
process.env.TZ = 'Europe/Rome';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['tests/setup.ts'],
    include: ['tests/unit/**/*.test.{ts,tsx}', 'tests/integration/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/domain/**', 'src/sync/**', 'src/data/**'],
      thresholds: {
        'src/domain/**': { lines: 90 },
        'src/sync/**': { lines: 90 },
      },
    },
  },
});
