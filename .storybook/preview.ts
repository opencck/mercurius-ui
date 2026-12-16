import type { Preview } from '@storybook/vue3-vite';
import { setup } from '@storybook/vue3-vite';
import ui from '@nuxt/ui/vue-plugin';
import UApp from '@nuxt/ui/components/App.vue';
import { addCollection } from '@iconify/vue';
import { icons } from '@iconify-json/lucide';
import { createSettings, memoryStorage, provideSettings, SETTINGS_KEYS } from '../src/settings/index.js';
import './preview.css';

// Every story runs inside UApp with the Mercurius theme. The toolbar picks the theme (dark by default) and the
// language (English by default); each story gets a settings store of its own in memory, starting from them, so the
// settings menu inside a story works and nothing is left in the browser's storage.
setup((app) => {
  app.use(ui);
});
addCollection(icons);

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: { title: 'Theme', items: ['dark', 'black', 'light'], dynamicTitle: true },
    },
    palette: {
      description: 'Console palette',
      toolbar: { title: 'Console palette', items: ['theme', 'black', 'dark', 'light'], dynamicTitle: true },
    },
    lang: {
      description: 'Language',
      toolbar: { title: 'Language', items: ['en', 'ru', 'zh'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'dark', lang: 'en', palette: 'theme' },
  decorators: [
    (story, context) => {
      const globals = context.globals as { theme?: string; lang?: string; palette?: string };
      const theme = globals.theme === 'light' || globals.theme === 'black' ? globals.theme : 'dark';
      const lang = globals.lang === 'ru' || globals.lang === 'zh' ? globals.lang : 'en';
      return {
        components: { UApp, story },
        setup() {
          provideSettings(createSettings(memoryStorage({ [SETTINGS_KEYS.theme]: theme, [SETTINGS_KEYS.lang]: lang, [SETTINGS_KEYS.palette]: globals.palette ?? 'theme' })));
        },
        template: '<UApp><story /></UApp>',
      };
    },
  ],
  parameters: { layout: 'fullscreen' },
};

export default preview;
