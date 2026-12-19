<script setup lang="ts">
import UAlert from '@nuxt/ui/components/Alert.vue';
import { onUnmounted, watch } from 'vue';

// A notice over the screen: a strip with even room on every side (the alert itself takes the whole width, the room is
// the padding of its frame, not a margin added to it), closed by its button; a passing one closes by itself.
// spec: brief/client-app.md#библиотека-компонентов-клиента (main repository)
const props = withDefaults(defineProps<{ text: string; tone?: 'neutral' | 'warning' | 'error'; closable?: boolean; seconds?: number }>(), { tone: 'neutral', closable: true, seconds: 0 });
const emit = defineEmits<{ close: [] }>();
let timer: ReturnType<typeof setTimeout> | null = null;
watch(() => props.text, (now) => {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (now !== '' && props.seconds > 0) {
    timer = setTimeout(() => emit('close'), props.seconds * 1000);
  }
}, { immediate: true });
onUnmounted(() => {
  if (timer !== null) {
    clearTimeout(timer);
  }
});
</script>

<template>
  <div v-if="text !== ''" class="shrink-0 px-3 pt-3" data-notice-bar>
    <UAlert
      :color="tone" variant="subtle" :description="text" :close="closable" class="w-full"
      @update:open="emit('close')"
    />
  </div>
</template>
