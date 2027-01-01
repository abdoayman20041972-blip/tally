import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { palette } from './src/theme/palette';
import { ar } from './src/i18n/ar';
import { buildTokensCss } from './src/theme/tokens';
import pkg from './package.json' with { type: 'json' };

const root = path.dirname(fileURLToPath(import.meta.url));

/** لون شريط المتصفح في index.html بيتحط من الباليت وقت البناء، مش رقم مكتوب بإيد. */
function themeColorPlugin() {
  return {
    name: 'tally-theme-color',
    transformIndexHtml(html: string) {
      return html.replace('%THEME_COLOR%', palette.light.primary);
    },
  };
}

/** tokens.css بيتولد من palette.ts قبل أي بناء (خطة 10.1). */
function tokensPlugin() {
  return {
    name: 'tally-tokens',
    buildStart() {
      fs.writeFileSync(path.join(root, 'src/theme/tokens.css'), buildTokensCss());
    },
  };
}

/** إصدار التطبيق ووقت البناء: بيتحطوا في الكود عشان سجل الأخطاء يكتبهم. */
const BUILD_TIME = new Date().toISOString();

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(BUILD_TIME),
    // نسخة البناء الحقيقية: شا الكوميت اللي اتبنى منه البندل. البناء بيحصل في
    // GitHub Actions (`GITHUB_SHA` موجود في بيئة الـrunner)، ولو البناء على
    // Cloudflare Pages نفسها بيبقى `CF_PAGES_COMMIT_SHA`.
    __COMMIT_SHA__: JSON.stringify(
      process.env['VITE_COMMIT_SHA'] ??
        process.env['GITHUB_SHA'] ??
        process.env['CF_PAGES_COMMIT_SHA'] ??
        '',
    ),
  },
  plugins: [
    react(),
    tokensPlugin(),
    themeColorPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: [
        'icons/icon.svg',
        'icons/favicon.svg',
        'icons/icon-192.png',
        'icons/icon-512.png',
      ],
      manifest: {
        name: 'Tally',
        short_name: 'Tally',
        description: ar.tagline,
        lang: 'ar',
        dir: 'rtl',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: palette.light.bg,
        theme_color: palette.light.primary,
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: '/icons/icon-512-maskable.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: false,
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,woff2,png,svg,ico,webmanifest,wasm}'],
        navigateFallback: '/index.html',
      },
      devOptions: { enabled: false },
    }),
  ],
  optimizeDeps: {
    exclude: ['@powersync/web'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // تقسيم الباندل: React وSupabase وPowerSync في chunks منفصلة عشان
        // المتصفح يكاشها لوحدها (الباندل الواحد كان ~649 كيلوبايت).
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          supabase: ['@supabase/supabase-js'],
          powersync: ['@powersync/web'],
        },
      },
    },
  },
});
