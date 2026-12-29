<template>
  <section class="shortsShelf">
    <h2
      v-if="hasHeading"
      class="heading"
    >
      <FontAwesomeIcon
        class="shortsIcon"
        :icon="['fas', 'yt-shorts-filled']"
      />
      {{ $t('Global.Shorts') }}
    </h2>
    <div
      class="shorts"
      :style="{ gridTemplateColumns: columns > 0 ? `repeat(${columns}, minmax(0, 1fr))` : null }"
    >
      <RouterLink
        v-for="short in visibleShorts"
        :key="short.videoId"
        class="short"
        :to="`/shorts/${short.videoId}`"
        :title="short.title"
      >
        <img
          class="picture"
          :src="getShortPicture(short.videoId)"
          alt=""
          loading="lazy"
          @load="replaceGreyPicture"
        >
        <h3
          class="title"
          dir="auto"
        >
          {{ short.title }}
        </h3>
        <span
          v-if="short.viewCount !== undefined"
          class="views"
        >
          {{ $t('Global.Counts.View Count', { count: formatNumber(short.viewCount) }, short.viewCount) }}
        </span>
      </RouterLink>
    </div>
    <button
      v-if="!isAndroid && columns > 0 && !isExpanded && shorts.length >= columns * 2"
      class="tonalButton expand"
      type="button"
      @click="isExpanded = true"
    >
      {{ $t('App.Show more') }}
    </button>
  </section>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref } from 'vue'

import { getShortPicture, replaceGreyPicture } from '../../helpers/api/shorts'
import { countInFullRows } from '../../helpers/grid-rows'
import { formatNumber } from '../../helpers/utils'

const props = defineProps({
  shorts: {
    type: Array,
    required: true
  },
  hasHeading: {
    type: Boolean,
    default: true
  },
  /** Set: only the first row, and the other full ones when the user asks for more. 0: all shorts */
  columns: {
    type: Number,
    default: 0
  }
})

const isAndroid = process.env.IS_ANDROID
const isExpanded = ref(false)

const visibleShorts = computed(() => {
  if (props.columns === 0) { return props.shorts }

  return props.shorts.slice(0, isExpanded.value ? countInFullRows(props.shorts.length, props.columns) : props.columns * (process.env.IS_ANDROID ? 2 : 1))
})
</script>

<style scoped src="./ShortsShelf.css" />
