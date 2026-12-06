import type { Meta, StoryObj } from '@storybook/vue3-vite';
import ChatList from '../src/components/ChatList.vue';
import ProjectList from '../src/components/ProjectList.vue';
import { chats, projects } from './fixtures.js';

const meta: Meta<typeof ProjectList> = {
  title: 'Lists/ProjectList',
  component: ProjectList,
  args: { projects },
};
export default meta;

export const Projects: StoryObj<typeof ProjectList> = {};
export const NoProjects: StoryObj<typeof ProjectList> = { args: { projects: [] } };
export const Chats: StoryObj<typeof ChatList> = {
  render: () => ({ components: { ChatList }, setup: () => ({ chats }), template: '<ChatList :chats="chats" />' }),
};
