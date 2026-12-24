import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      // Copies src/assets and assets/ into dist/ so root-relative URLs like
      // "/src/assets/images/..." and "/assets/logo/..." resolve in production builds.
      {
        name: 'copy-static-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const pairs: Array<[string, string]> = [
            [path.resolve(__dirname, 'src/assets'), path.resolve(distDir, 'src/assets')],
            [path.resolve(__dirname, 'assets'), path.resolve(distDir, 'assets')],
          ];
          for (const [srcDir, destDir] of pairs) {
            if (fs.existsSync(distDir) && fs.existsSync(srcDir)) {
              fs.cpSync(srcDir, destDir, { recursive: true, force: true });
            }
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
