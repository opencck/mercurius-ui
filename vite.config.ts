/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import ui from '@nuxt/ui/vite';

// For the tests and Storybook only: the library itself ships its sources, applications build them.
export default defineConfig({
  // no colour mode of Nuxt UI: its useDark() follows the system and would take the theme of the settings off the root
  // spec: brief/client-app.md#язык-тема-и-вид
  plugins: [vue(), ui({ router: false, colorMode: false, ui: { colors: { primary: 'mercury', secondary: 'gold', neutral: 'slate' } } })],
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'happy-dom',
    setupFiles: ['test/setup.ts'],
  },
});
