import type { StorybookConfig } from '@storybook/vue3-vite';

// Storybook builds with the Vite config of the repository (vue and Nuxt UI plugins).
const config: StorybookConfig = {
  stories: ['../stories/**/*.stories.ts'],
  framework: { name: '@storybook/vue3-vite', options: {} },
  core: { disableTelemetry: true },
};

export default config;
