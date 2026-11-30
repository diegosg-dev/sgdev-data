// @ts-check
import { defineConfig } from 'astro/config';

import react from '@astrojs/react';
import tailwindcss from '@tailwindcss/vite';

// https://astro.build/config
export default defineConfig({
  // The refresh server builds into a fresh folder each time (see server/refresh.mjs).
  outDir: process.env.ASTRO_OUT_DIR || "./dist",
  integrations: [react()],

  vite: {
    plugins: [tailwindcss()]
  }
});