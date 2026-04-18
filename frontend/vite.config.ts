import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import * as Sentry from '@sentry/vite-plugin';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    Sentry.vitePlugin({
      org: 'trd-network',
      project: 'shiftpilot',
      release: {
        name: `shiftpilot-frontend@${process.env.npm_package_version || '1.0.0'}`,
      },
      deploy: {
        env: process.env.NODE_ENV || 'development',
      },
      sourcemaps: {
        assets: './dist/**',
      },
      authToken: process.env.SENTRY_AUTH_TOKEN,
    }),
  ],
  build: {
    sourcemap: true,
    outDir: 'dist',
  },
});