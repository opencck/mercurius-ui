<script setup lang="ts">
import { computed } from 'vue';
import { encode } from 'uqr';

// A QR code of a short text as one SVG path: no HTML from a string, no picture fetched, nothing the page's CSP forbids.
const props = defineProps<{ text: string; label: string }>();

/** the dark modules as one path of unit squares, with the quiet zone of four modules around */
const code = computed(() => {
  const { data, size } = encode(props.text, { ecc: 'M', border: 0 });
  let d = '';
  data.forEach((row, y) => row.forEach((dark, x) => {
    if (dark) {
      d += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }));
  return { d, box: size + 8 };
});
</script>

<template>
  <svg :viewBox="`0 0 ${code.box} ${code.box}`" role="img" :aria-label="label" shape-rendering="crispEdges" class="h-44 w-44 rounded bg-white">
    <path :d="code.d" fill="#000" />
  </svg>
</template>
