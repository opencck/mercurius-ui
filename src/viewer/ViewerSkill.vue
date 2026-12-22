<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed, ref, watch } from 'vue';
import type { Session } from '../app/session.js';
import MessageText from '../components/MessageText.js';
import { t } from '../i18n.js';
import type { SkillPage } from '../protocol/index.js';
import CodeBlock from '../render/CodeBlock.js';
import { languageOfFile } from '../render/languages.js';
import './words.js';

// A skill as the agent reads it: the text of SKILL.md, what it needs, and its files by their folders; a file opens in
// the place of the text. A text of Markdown is drawn as an answer of the agent is, anything else as code: nothing of a
// skill is run or put in as markup.
// spec: brief/client-app.md#просмотр-скилла (main repository)
const props = defineProps<{ session: Session; project: number | null; name: string; openLink?: ((url: string) => void) | undefined }>();

const MAIN = 'SKILL.md';
const file = ref(MAIN);
const files = ref<string[]>([]);
/** undefined — being read */
const page = ref<SkillPage | { error: string } | undefined>(undefined);
let reads = 0;
watch(file, async (path) => {
  const n = ++reads;
  page.value = undefined;
  const got = await props.session.skill(props.project, props.name, path === MAIN ? null : path);
  if (n !== reads) {
    return;
  }
  page.value = got;
  if (path === MAIN && !('error' in got)) {
    files.value = got.files;
  }
}, { immediate: true });

/** the files under the names of their folders, those of the root first */
const folders = computed(() => {
  const out = new Map<string, string[]>([['', [MAIN]]]);
  for (const path of files.value) {
    const at = path.lastIndexOf('/') + 1;
    const folder = path.slice(0, at);
    out.set(folder, [...(out.get(folder) ?? []), path]);
  }
  return [...out];
});
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const markdown = computed(() => /\.(md|markdown)$/i.test(file.value));
</script>

<template>
  <div class="flex min-h-full flex-col" data-viewer-skill>
    <nav v-if="files.length > 0" class="max-h-60 shrink-0 overflow-y-auto border-b border-default px-3 py-2" :aria-label="t('skill.files')">
      <div v-for="[folder, list] in folders" :key="folder" class="mb-1">
        <p v-if="folder !== ''" class="flex items-center gap-1 text-xs text-dimmed" data-skill-folder><UIcon name="i-lucide-folder" class="shrink-0" /><span class="truncate" :title="folder">{{ folder }}</span></p>
        <div class="flex flex-wrap gap-1" :class="folder === '' ? '' : 'ps-4'">
          <button
            v-for="path in list" :key="path" type="button" class="max-w-full truncate rounded px-1.5 py-0.5 text-xs" :title="path" :aria-current="file === path ? 'true' : undefined"
            :class="file === path ? 'bg-elevated font-medium text-highlighted' : 'text-muted hover:bg-elevated'" :data-skill-file="path" @click="file = path"
          >
            {{ nameOf(path) }}
          </button>
        </div>
      </div>
    </nav>
    <p v-if="page === undefined" class="m-quiet p-3">{{ t('loading') }}</p>
    <p v-else-if="'error' in page" class="p-3 text-sm text-error" role="alert" data-skill-error>{{ page.error }}</p>
    <p v-else-if="page.binary" class="m-quiet m-auto p-6 text-center" data-skill-binary>{{ nameOf(file) }} · {{ page.size }} B<br>{{ t('skill.notText') }}</p>
    <div v-else class="p-3">
      <details v-if="page.header !== ''" class="mb-3 text-xs text-muted" data-skill-header>
        <summary class="cursor-pointer">{{ t('skill.needs') }}</summary>
        <pre class="mt-1 whitespace-pre-wrap">{{ page.header }}</pre>
      </details>
      <div data-skill-text>
        <MessageText v-if="markdown" :text="page.text" v-bind="openLink === undefined ? {} : { openLink }" :resolve-image="() => null" />
        <CodeBlock v-else :text="page.text" :lang="languageOfFile(file)" :limit="Infinity" />
      </div>
    </div>
  </div>
</template>
