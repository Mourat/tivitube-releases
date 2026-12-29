<template>
  <!-- Below the buttons of the player, so its replay button stays usable -->
  <div
    class="endPicture"
    aria-hidden="true"
  >
    <img
      v-if="thumbnail"
      :src="thumbnail"
      alt=""
    >
  </div>
  <!-- On the phone the recommendations stand right below the video, so there is only the button -->
  <section
    class="endScreen"
    :class="{ phone: isAndroid }"
    :aria-label="t('Up Next')"
  >
    <button
      class="endReplay shaka-no-propagation"
      type="button"
      :aria-label="t('App.Watch again')"
      @click="emit('replay')"
    >
      <FontAwesomeIcon :icon="['fas', 'rotate-right']" />
      <template v-if="!isAndroid">
        {{ t('App.Watch again') }}
      </template>
    </button>
    <div
      v-if="!isAndroid && cards.length > 0"
      class="endCards"
    >
      <RouterLink
        v-for="card in cards"
        :key="card.id"
        class="endCard"
        :to="`/watch/${card.id}`"
      >
        <img
          v-if="card.picture"
          :src="card.picture"
          :class="{ blur: blurThumbnails }"
          alt=""
        >
        <span
          v-if="card.duration"
          class="endDuration"
        >{{ card.duration }}</span>
        <span class="endText">
          <span
            class="endTitle"
            dir="auto"
          >{{ card.title }}</span>
          <bdi class="endAuthor">{{ card.author }}</bdi>
        </span>
      </RouterLink>
    </div>
  </section>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import store from '../../store/index'
import { formatDurationAsTimestamp, toDistractionFreeTitle } from '../../helpers/utils'

const props = defineProps({
  /** The recommendations that the page has already loaded */
  videos: {
    type: Array,
    required: true
  },
  thumbnail: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['replay'])

const { t } = useI18n()
const isAndroid = !!process.env.IS_ANDROID

const PICTURES = { start: 'hq1', middle: 'hq2', end: 'hq3' }

const blurThumbnails = computed(() => store.getters.getBlurThumbnails)

const cards = computed(() => props.videos.map(video => {
  const id = video.videoId
  const deArrow = store.getters.getDeArrowCache[id]
  const title = (store.getters.getUseDeArrowTitles && deArrow?.title) || video.title

  return {
    id,
    author: video.author,
    title: store.getters.getShowDistractionFreeTitles ? toDistractionFreeTitle(title) : title,
    duration: video.liveNow || !video.lengthSeconds ? '' : formatDurationAsTimestamp(video.lengthSeconds),
    picture: getPicture(id, deArrow)
  }
}))

/**
 * @param {string} id
 * @param {{ thumbnail?: string } | undefined} deArrow
 */
function getPicture(id, deArrow) {
  const preference = store.getters.getThumbnailPreference
  if (preference === 'hidden') { return null }
  if (store.getters.getUseDeArrowThumbnails && deArrow?.thumbnail) { return deArrow.thumbnail }

  const host = store.getters.getBackendPreference === 'invidious'
    ? store.getters.getCurrentInvidiousInstanceUrl
    : 'https://i.ytimg.com'
  return `${host}/vi/${id}/${PICTURES[preference] ?? 'hqdefault'}.jpg`
}
</script>

<style scoped src="./EndScreen.css" />
