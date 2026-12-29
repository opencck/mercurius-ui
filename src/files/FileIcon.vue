<script setup lang="ts">
import UIcon from '@nuxt/ui/components/Icon.vue';
import { computed } from 'vue';
import { folderTone, iconOf } from './icons.js';
import './icons.css';
import './files.css';

// The icon of a file or a folder: a sign of the file-icons fonts, or an own one where the table knows nothing.
// spec: brief/client-app.md#панель-файлов (main repository)
const props = withDefaults(defineProps<{ path: string; kind?: 'file' | 'folder' | 'link'; open?: boolean }>(), { kind: 'file', open: false });

const icon = computed(() => iconOf(props.path, props.kind === 'folder' ? 'folder' : 'file'));
const own = computed(() => (props.kind === 'folder' ? (props.open ? 'i-lucide-folder-open' : 'i-lucide-folder') : 'i-lucide-file'));
const tone = computed(() => (props.kind === 'folder' ? 'm-folder ' + folderTone(props.path.slice(props.path.lastIndexOf('/') + 1)) : 'm-file'));
</script>

<template>
  <span v-if="icon.icon !== ''" class="m-fi" :class="[`m-fi-${icon.icon}`, icon.tone]" aria-hidden="true" :data-file-icon="icon.icon" />
  <UIcon v-else :name="own" class="m-fi-own" :class="tone" aria-hidden="true" :data-file-icon="kind" />
</template>
