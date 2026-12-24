// @ts-check
/// <reference types="node" />
import { defineConfig, fontProviders } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'url';
import path from 'path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  site: 'https://phew.blue',
  output: 'static',
  integrations: [sitemap()],
  // Geist (the brand's type) is vendored into src/assets/fonts and emitted with
  // the build, so first paint costs no third-party round trip and the build
  // itself needs no network for fonts — the Docker/CI build stays reproducible.
  // Each is one variable file carrying every weight.
  fonts: [
    {
      name: 'Geist',
      cssVariable: '--font-geist',
      provider: fontProviders.local(),
      fallbacks: ['system-ui', 'sans-serif'],
      options: { variants: [{ weight: '100 900', style: 'normal', src: ['./src/assets/fonts/Geist-Variable.woff2'] }] },
    },
    {
      name: 'Geist Mono',
      cssVariable: '--font-geist-mono',
      provider: fontProviders.local(),
      fallbacks: ['ui-monospace', 'monospace'],
      options: { variants: [{ weight: '100 900', style: 'normal', src: ['./src/assets/fonts/GeistMono-Variable.woff2'] }] },
    },
  ],
  // Code blocks carry both palettes; global.css picks one by the device's scheme.
  markdown: {
    shikiConfig: { themes: { light: 'github-light', dark: 'github-dark' }, defaultColor: false },
  },
  vite: {
    plugins: [tailwindcss()],
    // The software pages refresh their release data at runtime through a
    // same-origin /api/gh mirror that nginx serves and caches in production
    // (see nginx.conf). `npm run dev` has no nginx in front of it, so stand
    // the same path up here — otherwise the refresh silently 404s in dev and
    // the one code path worth exercising locally never runs.
    server: {
      proxy: {
        '/api/gh': {
          target: 'https://api.github.com',
          changeOrigin: true,
          rewrite: p => p.replace(/^\/api\/gh/, '/repos'),
        },
      },
    },
    resolve: {
      alias: {
        '@assets': path.resolve(__dirname, 'src/assets'),
      },
    },
  },
});
