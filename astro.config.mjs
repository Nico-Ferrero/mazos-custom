// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
// The host decides where the site lives: the root by default (Cloudflare Pages, local dev),
// or a sub-path such as /mazos-custom for a GitHub Pages project site.
export default defineConfig({
  site: process.env.SITE_URL || undefined,
  base: process.env.BASE_PATH || '/',

  integrations: [react()],

  vite: {
    plugins: [tailwindcss()]
  }
});