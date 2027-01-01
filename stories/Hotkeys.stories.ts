import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { createHotkeys } from '../src/app/hotkeys.js';
import HotkeysSection from '../src/manage/HotkeysSection.vue';
import { memoryStorage } from '../src/settings/index.js';

// The section of the hotkeys in the management: the keys of the app on this device. Here the keys live in memory, so
// a change is gone with the page.
const meta: Meta<typeof HotkeysSection> = { title: 'Manage/Hotkeys', component: HotkeysSection };
export default meta;
type Story = StoryObj<typeof HotkeysSection>;

export const FromTheStart: Story = { args: { keys: createHotkeys(memoryStorage()), platform: 'other' } };

export const Changed: Story = {
  args: {
    keys: createHotkeys(memoryStorage({ 'mercurius.hotkeys': JSON.stringify({ palette: ['Ctrl+Shift+KeyP'], 'pane.close': [] }) })),
    platform: 'other',
  },
};

export const OnAMac: Story = { args: { keys: createHotkeys(memoryStorage()), platform: 'mac' } };
