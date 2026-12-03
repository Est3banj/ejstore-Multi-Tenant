import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = fileURLToPath(new URL('../../', import.meta.url));
const modules = fileURLToPath(new URL('./node_modules/', import.meta.url));
const packages = ['react', 'react-dom', 'react-router-dom', 'framer-motion', 'lucide-react', '@tanstack/react-query', '@testing-library/react', '@testing-library/jest-dom', 'vitest', 'zustand'];
export default defineConfig({
  root,
  server: { fs: { allow: [root] } },
  esbuild: { jsx: 'automatic' },
  resolve: { alias: [
    ...packages.map(name => ({ find: new RegExp(`^${name}(/.*)?$`), replacement: `${modules}${name}$1` })),
    { find: /^firebase(\/.*)?$/, replacement: `${root}tests/security-rules/node_modules/firebase$1` },
  ] },
  test: {
    globals: true,
    environment: 'jsdom',
    projects: [
      { extends: true, test: {
        name: 'focused',
        setupFiles: [`${root}src/test/setup.ts`, `${root}tests/security-frontend/setup.ts`],
        include: ['src/services/marketplace.test.ts', 'src/test/DiamondAvailability.test.tsx', 'src/test/StockAvailability.test.tsx', 'src/test/PurchaseCredentialRecovery.test.tsx', 'src/test/WompiPayments.test.tsx', 'src/test/WompiReturn.test.tsx', 'src/test/PublicLinks.test.tsx', 'src/test/PublicAccountEntry.test.tsx', 'src/test/LegacyAdapters.test.tsx'],
      } },
      { extends: true, test: {
        name: 'contracts',
        env: {
          VITE_FIREBASE_MEASUREMENT_ID: 'G-SYNTHETIC', VITE_API_URL: '',
          VITE_FIREBASE_API_KEY: 'synthetic', VITE_FIREBASE_AUTH_DOMAIN: 'synthetic.invalid',
          VITE_FIREBASE_PROJECT_ID: 'demo-unified-auth', VITE_FIREBASE_STORAGE_BUCKET: 'synthetic.invalid',
          VITE_FIREBASE_MESSAGING_SENDER_ID: 'synthetic', VITE_FIREBASE_APP_ID: 'synthetic',
        },
        include: ['tests/security-frontend/contracts.test.tsx'],
        // No internal mocks from setup.ts: exercise real services and stores.
        setupFiles: [`${root}tests/security-frontend/sdk-boundary.ts`],
      } },
    ],
    // Resolve Zustand's React through this isolated runner's alias, too.
    server: { deps: { inline: ['zustand'] } },
    maxWorkers: 1,
    fileParallelism: false,
  },
});
