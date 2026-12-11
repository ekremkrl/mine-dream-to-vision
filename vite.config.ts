import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Zero-dependency Vite 8 plugin that stamps the built hashed assets from dist/assets/
 * and a unique build version directly into dist/sw.js for reliable offline PWA startup.
 */
function injectSwPrecacheManifest(): Plugin {
  let outDir = 'dist';
  return {
    name: 'mine-inject-sw-precache',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    closeBundle() {
      const distRoot = path.resolve(process.cwd(), outDir);
      const swPath = path.join(distRoot, 'sw.js');
      if (!fs.existsSync(swPath)) return;

      const assetsDir = path.join(distRoot, 'assets');
      const assetUrls: string[] = [];
      if (fs.existsSync(assetsDir)) {
        for (const entry of fs.readdirSync(assetsDir)) {
          if (/\.(js|css|woff2?|png|jpg|jpeg|svg|webp)$/i.test(entry)) {
            assetUrls.push(`./assets/${entry}`);
          }
        }
      }

      const precacheList = [
        './',
        './index.html',
        './manifest.webmanifest',
        './icon-192.png',
        './icon-512.png',
        ...assetUrls,
      ];
      const version = `mine-v2-7-${Date.now().toString(36)}`;
      const raw = fs.readFileSync(swPath, 'utf8');
      const injected = raw
        .replaceAll("'__CACHE_VERSION__'", JSON.stringify(version))
        .replaceAll('__PRECACHE_ASSETS__', JSON.stringify(precacheList));
      fs.writeFileSync(swPath, injected, 'utf8');
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), injectSwPrecacheManifest()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/astronomy-engine')) return 'vendor-astronomy';
          if (id.includes('node_modules/mediabunny')) return 'vendor-mediabunny';
          if (id.includes('node_modules/lucide-react')) return 'vendor-icons';
        },
      },
    },
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    cors: true,
    fs: {
      strict: false,
    },
  },
});
