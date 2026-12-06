import type { Preview } from '@storybook/vue3-vite';
import { setup } from '@storybook/vue3-vite';
import ui from '@nuxt/ui/vue-plugin';
import UApp from '@nuxt/ui/components/App.vue';
import { addCollection } from '@iconify/vue';
import { icons } from '@iconify-json/lucide';
import './preview.css';

// Every story runs inside UApp with the Mercurius theme; the toolbar switches dark (the default) and light.
setup((app) => {
  app.use(ui);
});
addCollection(icons);

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Theme',
      toolbar: { title: 'Theme', items: ['dark', 'light'], dynamicTitle: true },
    },
  },
  initialGlobals: { theme: 'dark' },
  decorators: [
    (story, context) => {
      document.documentElement.classList.toggle('dark', context.globals.theme !== 'light');
      return { components: { UApp, story }, template: '<UApp><story /></UApp>' };
    },
  ],
  parameters: { layout: 'fullscreen' },
};

export default preview;
