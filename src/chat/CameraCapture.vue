<script setup lang="ts">
import UButton from '@nuxt/ui/components/Button.vue';
import UModal from '@nuxt/ui/components/Modal.vue';
import USelect from '@nuxt/ui/components/Select.vue';
import { computed, onUnmounted, ref, watch } from 'vue';
import { createCamera, MAX_VIDEO_SECONDS, type Camera, type Shot } from '../app/camera.js';
import { t } from '../i18n.js';
import { fill } from './words.js';

// The window of a shot from the camera: the preview, the choice of the camera, "photo" and "video" (with its sound, up
// to a minute), the time of the recording, then "retake", "attach" and "cancel". The camera is asked for when the
// window opens — after the person pressed the button of the input — and goes off after the shot, on cancel, when the
// window closes and when the page is hidden. What was taken is given to the input as a file of the message.
// spec: brief/client-app.md#фото-и-видео-с-камеры (main repository)
const props = defineProps<{ camera?: Camera }>();
const open = defineModel<boolean>('open', { required: true });
const emit = defineEmits<{ taken: [file: File, extra: { duration?: number }] }>();

const camera = props.camera ?? createCamera();
const preview = ref<HTMLVideoElement | null>(null);
const shotUrl = ref('');

watch(open, (on) => {
  if (on) {
    void camera.open();
  } else {
    camera.close();
  }
}, { immediate: true });
// the preview follows the stream of the camera
watch([preview, camera.stream], ([el, s]) => {
  if (el !== null) {
    try {
      el.srcObject = s;
    } catch {
      // an element that takes no such stream leaves the preview dark; the shot still works from it
    }
  }
});
watch(camera.shot, (s: Shot | null) => {
  if (shotUrl.value !== '') {
    URL.revokeObjectURL(shotUrl.value);
  }
  shotUrl.value = s === null ? '' : URL.createObjectURL(s.blob);
});

// a hidden page gives the camera back at once
const onHidden = (): void => {
  if (document.visibilityState === 'hidden' && camera.state.value !== 'taken') {
    open.value = false;
  }
};
document.addEventListener('visibilitychange', onHidden);
onUnmounted(() => {
  document.removeEventListener('visibilitychange', onHidden);
  camera.close();
  if (shotUrl.value !== '') {
    URL.revokeObjectURL(shotUrl.value);
  }
});

const clock = computed(() => `0:${String(camera.seconds.value).padStart(2, '0')} / 0:${String(MAX_VIDEO_SECONDS).padStart(2, '0')}`);
const items = computed(() => camera.devices.value.map(d => ({ label: d.label, value: d.id })));
const chosen = computed({
  get: () => camera.device.value || camera.devices.value[0]?.id || '',
  set: (id: string) => void camera.open(id),
});

function attach(): void {
  const s = camera.shot.value;
  if (s === null) {
    return;
  }
  emit('taken', new File([s.blob], s.name, { type: s.type }), s.duration === undefined ? {} : { duration: s.duration });
  open.value = false;
}
</script>

<template>
  <UModal v-model:open="open" :title="t('camera.title')" :description="t('camera.about')" data-camera>
    <template #body>
      <div class="flex flex-col gap-3">
        <div class="relative aspect-[4/3] overflow-hidden rounded-md bg-black">
          <video v-show="camera.state.value === 'preview' || camera.state.value === 'recording'" ref="preview" autoplay muted playsinline class="size-full object-contain" data-camera-preview />
          <img v-if="camera.shot.value?.kind === 'photo'" :src="shotUrl" :alt="t('camera.photo')" class="size-full object-contain" data-camera-photo />
          <video v-else-if="camera.shot.value?.kind === 'video'" :src="shotUrl" controls playsinline class="size-full object-contain" data-camera-video />
          <p v-if="camera.state.value === 'asking'" class="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-white/80">{{ t('camera.asking') }}</p>
          <p v-if="camera.state.value === 'failed'" class="absolute inset-0 flex items-center justify-center p-4 text-center text-sm text-error" role="alert" data-camera-problem>{{ t('camera.' + camera.error.value) }}</p>
          <div v-if="camera.state.value === 'recording'" class="absolute start-2 top-2 flex items-center gap-2 rounded-full bg-black/60 px-2 py-0.5 text-xs text-white" role="status" data-camera-recording>
            <span class="size-2 animate-pulse rounded-full bg-error" aria-hidden="true" />
            <span class="font-mono">{{ clock }}</span>
          </div>
        </div>
        <USelect v-if="items.length > 1 && (camera.state.value === 'preview')" v-model="chosen" :items="items" size="sm" :aria-label="t('camera.choose')" data-camera-choose />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="ghost" :label="t('cancel')" data-camera-cancel @click="open = false" />
        <template v-if="camera.state.value === 'preview'">
          <UButton color="neutral" variant="soft" icon="i-lucide-video" :label="t('camera.video')" data-camera-start @click="camera.startVideo()" />
          <UButton icon="i-lucide-camera" :label="t('camera.photo')" data-camera-shoot @click="preview && camera.photo(preview)" />
        </template>
        <UButton v-else-if="camera.state.value === 'recording'" color="error" icon="i-lucide-square" :label="t('camera.stop')" data-camera-stop @click="camera.stopVideo()" />
        <template v-else-if="camera.state.value === 'taken'">
          <UButton color="neutral" variant="soft" icon="i-lucide-rotate-ccw" :label="t('camera.retake')" data-camera-retake @click="camera.retake()" />
          <UButton icon="i-lucide-paperclip" :label="camera.shot.value?.kind === 'video' ? fill('camera.attachVideo', { s: camera.shot.value?.duration ?? 0 }) : t('camera.attach')" data-camera-attach @click="attach" />
        </template>
        <UButton v-else-if="camera.state.value === 'failed'" color="neutral" variant="soft" icon="i-lucide-rotate-ccw" :label="t('camera.again')" @click="camera.open()" />
      </div>
    </template>
  </UModal>
</template>
