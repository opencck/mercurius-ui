import type { Meta, StoryObj } from '@storybook/vue3-vite';
import SettingsPanel from '../src/components/SettingsPanel.vue';
import ViewSwitch from '../src/components/ViewSwitch.vue';

// The settings menu's content and the view switch of the header. A choice applies at once (try the theme).
const meta: Meta<typeof SettingsPanel> = {
  title: 'Shell/Settings',
  component: SettingsPanel,
  render: () => ({ components: { SettingsPanel }, template: '<div class="w-72"><SettingsPanel /></div>' }),
};
export default meta;

type Story = StoryObj<typeof SettingsPanel>;

export const Panel: Story = {};
export const PanelRussian: Story = { globals: { lang: 'ru' } };
export const PanelChineseLight: Story = { globals: { lang: 'zh', theme: 'light' } };
export const Switch: Story = {
  render: () => ({
    components: { ViewSwitch },
    data: () => ({ mode: 'chat' }),
    template: '<div class="p-4"><ViewSwitch v-model="mode" /><p class="mt-2 text-sm text-muted">{{ mode }}</p></div>',
  }),
};
