<template>
  <span
    class="musicCover"
    :class="shown.length > 1 && ['mixed', `of${shown.length}`]"
  >
    <img
      v-for="(picture, index) in shown"
      :key="index"
      :src="resizePicture(picture, shown.length > 1 ? size / 2 : size)"
      loading="lazy"
      alt=""
      @error="$event.target.style.visibility = 'hidden'"
      @load="$event.target.style.visibility = ''"
    >
    <FontAwesomeIcon
      v-if="shown.length === 0"
      :icon="['fas', 'music']"
    />
  </span>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'

import { resizePicture } from '../android/music/parse'
import { coverOf } from '../android/music/queue'

const props = defineProps({
  /** Of the songs in a playlist, or the one picture of anything else */
  pictures: {
    type: Array,
    required: true
  },
  size: {
    type: Number,
    required: true
  }
})

const shown = computed(() => coverOf(props.pictures))
</script>

<style scoped>
.musicCover {
  block-size: 100%;
  display: grid;
  inline-size: 100%;
  overflow: hidden;
  place-items: center;
}

img {
  block-size: 100%;
  border-radius: inherit;
  display: block;
  inline-size: 100%;
  min-block-size: 0;
  min-inline-size: 0;
  object-fit: cover;
}

/* Squares of two sizes fill the whole square, see `coverOf` in queue.js */
.mixed {
  --side: 3;

  box-sizing: border-box;
  gap: 1.2rem;
  grid-template: repeat(var(--side), 1fr) / repeat(var(--side), 1fr);
  padding: 1.2rem;
}

.of4 {
  --side: 2;
}

.mixed img {
  border-radius: 1.2rem;
}

.of6 img:first-child {
  grid-area: span 2 / span 2;
}
</style>
