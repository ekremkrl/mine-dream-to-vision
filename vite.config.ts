import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { renderSeoPage } from './src/utils/seoPages.ts';

/**
 * Stamps crawlable landing content + per-language head tags into index.html and writes
 * /tr/index.html and /en/index.html (separate URLs with hreflang) next to it.
 */
function mineSeoPages(): Plugin {
  let outDir = 'dist';
  return {
    name: 'mine-seo-pages',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        return renderSeoPage(html, 'root');
      },
    },
    closeBundle() {
      const distRoot = path.resolve(process.cwd(), outDir);
      const indexPath = path.join(distRoot, 'index.html');
      if (!fs.existsSync(indexPath)) return;
      const template = fs.readFileSync(indexPath, 'utf8');
      for (const lang of ['tr', 'en'] as const) {
        fs.mkdirSync(path.join(distRoot, lang), { recursive: true });
        fs.writeFileSync(path.join(distRoot, lang, 'index.html'), renderSeoPage(template, lang), 'utf8');
      }
    },
  };
}

/**
 * Zero-dependency Vite 8 plugin that stamps ONLY the lean core Studio shell assets
 * (plus local sample photos) into dist/sw.js so initial PWA install stays ultra-light
 * while lazy chunks (astronomy, mediabunny MP4, timelock BLS, modals) cache on demand.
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
      const coreAssetUrls: string[] = [];
      if (fs.existsSync(assetsDir)) {
        for (const entry of fs.readdirSync(assetsDir)) {
          const isCoreShellAsset =
            /^index-[A-Za-z0-9_-]+\.(js|css)$/i.test(entry) ||
            /^rolldown-runtime-[A-Za-z0-9_-]+\.js$/i.test(entry) ||
            /^vendor-icons-[A-Za-z0-9_-]+\.js$/i.test(entry);
          if (isCoreShellAsset) {
            coreAssetUrls.push(`./assets/${entry}`);
          }
        }
      }

      const samplesDir = path.join(distRoot, 'samples');
      const sampleUrls: string[] = [];
      if (fs.existsSync(samplesDir)) {
        for (const entry of fs.readdirSync(samplesDir)) {
          if (/\.(jpe?g|png|webp)$/i.test(entry)) {
            sampleUrls.push(`./samples/${entry}`);
          }
        }
      }

      const precacheList = [
        './',
        './index.html',
        './manifest.webmanifest',
        './icon-192.png',
        './icon-512.png',
        './icon-maskable-192.png',
        './icon-maskable-512.png',
        './apple-touch-icon.png',
        ...sampleUrls,
        ...coreAssetUrls,
      ];
      const isPreviewBuild = process.env.VITE_PREVIEW_MODE === 'monthly-plan-v2';
      const version = isPreviewBuild
        ? `mine-preview-v2-${Date.now().toString(36)}`
        : `mine-v3-10-${Date.now().toString(36)}`;
      const raw = fs.readFileSync(swPath, 'utf8');
      const injected = raw
        .replaceAll("'__CACHE_VERSION__'", JSON.stringify(version))
        .replaceAll('__PRECACHE_ASSETS__', JSON.stringify(precacheList));
      fs.writeFileSync(swPath, injected, 'utf8');
    },
  };
}

/**
 * Copies ONNX Runtime Web WASM + ESM glue files into dist/ort/ (outside dist/assets/
 * so the PWA Service Worker never precaches them on initial load!). This keeps our
 * Content-Security-Policy strictly `script-src 'self' 'wasm-unsafe-eval'` with zero
 * third-party script CDNs when the user opts into on-device AI Portrait Cutout.
 */
function copyOnnxWasmAssets(): Plugin {
  let outDir = 'dist';
  const ortSrcDir = path.resolve(process.cwd(), 'node_modules/onnxruntime-web/dist');
  const ortFiles = [
    'ort-wasm-simd-threaded.mjs',
    'ort-wasm-simd-threaded.wasm',
    'ort-wasm-simd-threaded.asyncify.mjs',
    'ort-wasm-simd-threaded.asyncify.wasm',
  ];

  return {
    name: 'mine-copy-onnx-wasm',
    configResolved(config) {
      outDir = config.build.outDir;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        const match = cleanUrl.match(/\/ort\/(ort-wasm-simd-threaded(?:\.asyncify)?\.(?:mjs|wasm))$/);
        if (!match) {
          next();
          return;
        }
        const filePath = path.join(ortSrcDir, match[1]);
        if (!fs.existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader(
          'Content-Type',
          match[1].endsWith('.wasm') ? 'application/wasm' : 'application/javascript; charset=utf-8'
        );
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      const targetDir = path.resolve(process.cwd(), outDir, 'ort');
      fs.mkdirSync(targetDir, { recursive: true });
      for (const file of ortFiles) {
        const src = path.join(ortSrcDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(targetDir, file));
        }
      }
    },
  };
}

const APP_PACKAGE_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      version?: string;
    };
    return typeof pkg.version === 'string' && pkg.version.trim() ? pkg.version.trim() : '3.25.10';
  } catch {
    return '3.25.10';
  }
})();

// https://vite.dev/config/
export default defineConfig({
  define: {
    __MINE_APP_VERSION__: JSON.stringify(APP_PACKAGE_VERSION),
  },
  plugins: [react(), copyOnnxWasmAssets(), injectSwPrecacheManifest(), mineSeoPages()],
  worker: {
    format: 'es',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/@huggingface/transformers') || id.includes('node_modules/onnxruntime-web')) {
            return 'vendor-ai-cutout';
          }
          if (id.includes('node_modules/astronomy-engine')) return 'vendor-astronomy';
          if (id.includes('node_modules/mediabunny')) return 'vendor-mediabunny';
          if (id.includes('node_modules/@noble/')) return 'vendor-timelock';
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
