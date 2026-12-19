import type { Meta, StoryObj } from '@storybook/vue3-vite';
import { ref } from 'vue';
import FieldRow from '../src/kit/FieldRow.vue';
import InlineEdit from '../src/kit/InlineEdit.vue';
import MultiPick from '../src/kit/MultiPick.vue';
import PickButton from '../src/kit/PickButton.vue';
import RowMenu from '../src/kit/RowMenu.vue';
import SearchField from '../src/kit/SearchField.vue';

// The library of the client: the parts every screen is built of — a choice with a search (as the menus of the
// console), several values as chips, a value changed in place, the search of a list, the menu «⋯» of a row and the
// row of a form. A new screen takes these before writing its own.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const meta: Meta = {
  title: 'Kit/Parts',
  render: () => ({
    components: { FieldRow, InlineEdit, MultiPick, PickButton, RowMenu, SearchField },
    setup: () => {
      const zone = ref('');
      const name = ref('Site');
      const tools = ref(['web_search', 'git']);
      const query = ref('');
      return {
        zone, name, tools, query,
        zones: ['UTC', 'Europe/Moscow', 'Asia/Shanghai'].map(z => ({ id: z, label: z, icon: 'i-lucide-clock' })),
        all: ['web_search', 'git', 'browser', 'run_command'].map(z => ({ id: z, label: z, icon: 'i-lucide-wrench' })),
      };
    },
    template: `
      <div class="flex max-w-2xl flex-col gap-4 p-4">
        <SearchField v-model="query" placeholder="Find" />
        <FieldRow label="Name" hint="Changed in place">
          <InlineEdit name="n" :value="name" save-label="Save" cancel-label="Cancel" edit-label="Change" @save="name = $event" />
        </FieldRow>
        <FieldRow label="Time zone">
          <PickButton name="zone" :items="zones" :value="zone" auto="As the agent" placeholder="Find a time zone" @choose="zone = $event" />
        </FieldRow>
        <FieldRow label="Tools">
          <MultiPick name="tools" :chosen="tools" :items="all" placeholder="Find" add-label="Add" remove-label="Remove {value}"
            @add="tools = [...tools, $event]" @remove="tools = tools.filter(t => t !== $event)" />
        </FieldRow>
        <div class="flex items-center gap-2 text-sm">A row <span class="flex-1" /><RowMenu label="More" :actions="[{ id: 'a', label: 'Rename' }, { id: 'b', label: 'Delete', danger: true }]" /></div>
      </div>`,
  }),
};
export default meta;
export const Parts: StoryObj = {};
