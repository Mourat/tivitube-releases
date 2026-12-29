<template>
  <div
    class="musicItem"
    :class="{ asCard: isCard, isCurrent: isActive }"
  >
    <component
      :is="item.type === 'page' ? RouterLink : 'button'"
      class="main"
      :to="item.type === 'page' ? item.to ?? pageAddress(item) : undefined"
      :type="item.type === 'page' ? undefined : 'button'"
      :aria-current="isActive ? 'true' : null"
      @click="item.type === 'song' && (isActive ? togglePlay() : emit('play'))"
    >
      <span
        v-if="item.number && !isCard"
        class="number"
      ><FontAwesomeIcon
        v-if="isActive"
        :icon="stateIcon"
      /><template v-else>{{ item.number }}</template></span>
      <span
        v-else
        class="picture"
      >
        <img
          class="cover"
          :class="{ round: item.isArtist }"
          :src="resizePicture(item.picture, isCard ? 480 : 168)"
          loading="lazy"
          alt=""
        >
        <span
          v-if="isActive"
          class="playState"
        ><FontAwesomeIcon :icon="stateIcon" /></span>
      </span>
      <span class="texts">
        <span class="titleLine">
          <span
            class="title"
            dir="auto"
          >{{ item.title }}</span>
          <ClipMark
            v-if="item.clipId && !isCard"
            role="img"
            :aria-label="$t('App.Has clip')"
          />
        </span>
        <span
          class="subtitle"
          dir="auto"
        ><FontAwesomeIcon
          v-if="item.type === 'song' && getSaved('song', item.videoId)"
          class="savedMark"
          :icon="['fas', 'yt-download']"
        />{{ [item.subtitle, item.type === 'song' && !isCard ? item.duration : ''].filter(Boolean).join(' • ') }}</span>
      </span>
    </component>
    <button
      v-if="item.type === 'song' && !isCard"
      class="more"
      type="button"
      :aria-label="$t('App.More')"
      @click="songOfMenu = item"
    >
      <FontAwesomeIcon :icon="['fas', 'ellipsis-v']" />
    </button>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import ClipMark from './ClipMark.vue'

import { pageAddress, songOfMenu } from './addresses'
import { resizePicture } from './parse'
import { isGoing, song, togglePlay } from './player'
import { getSaved } from '../offline/offline'

const props = defineProps({
  /** @type {import('vue').PropType<import('./parse').Song | import('./parse').Page>} */
  item: {
    type: Object,
    required: true
  },
  /** A large picture with the text below it */
  isCard: Boolean,
  /** For the queue, where the same song may stand twice */
  isCurrent: {
    type: Boolean,
    default: undefined
  }
})
const emit = defineEmits(['play'])

const isActive = computed(() => props.isCurrent ?? (props.item.type === 'song' && props.item.videoId === song.value?.videoId))
// What a press does
const stateIcon = computed(() => ['fas', isGoing.value ? 'pause' : 'play'])
</script>
