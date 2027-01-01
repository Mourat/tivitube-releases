<template>
  <button
    class="card"
    :class="kind"
    type="button"
    @click="open"
    @longpress="prepare"
    @menu="openMenu"
  >
    <span
      class="picture"
      :style="item.color && { background: item.color }"
    >
      <img
        v-if="picture"
        :src="picture"
        loading="lazy"
        alt=""
        @load="replaceGreyPicture"
      >
      <span
        v-if="badge"
        class="badge"
        :class="{ live: item.liveNow }"
      >{{ badge }}</span>
      <span
        v-if="prepared"
        class="badge prepared"
      >{{ prepared.isReady ? t('App.Ready') : t('App.Preparing') }}</span>
      <span
        v-if="watched"
        class="watched"
        :style="{ inlineSize: `${watched}%` }"
      />
      <span
        v-if="kind === 'tile'"
        class="name"
      >{{ item.title }}</span>
    </span>
    <template v-if="kind !== 'tile'">
      <span
        class="title"
        dir="auto"
      >{{ item.title ?? item.name }}</span>
      <span
        v-for="line in lines"
        :key="line"
        class="line"
        dir="auto"
      >{{ line }}</span>
    </template>
  </button>
</template>

<script setup>
import { computed, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import store from '../renderer/store/index'
import { loadVideo } from '../renderer/helpers/api/load-video'
import { getShortPicture, replaceGreyPicture } from '../renderer/helpers/api/shorts'
import { rememberVideo } from '../renderer/helpers/known-videos'
import { preparedVideos, prepareVideo } from '../renderer/helpers/prepare-video'
import { formatDurationAsTimestamp, formatNumber, getRelativeTimeFromDate, showToast } from '../renderer/helpers/utils'
import { openCardMenu } from './card-menu'

const props = defineProps({
  item: {
    type: Object,
    required: true
  },
  /** @type {import('vue').PropType<'video' | 'short' | 'playlist' | 'channel' | 'tile'>} */
  kind: {
    type: String,
    required: true
  },
  /** The videos of a playlist play one after another */
  playlistId: {
    type: String,
    default: ''
  }
})

const { t } = useI18n()
const router = useRouter()

const picture = computed(() => {
  const { videoId, thumbnail } = props.item
  if (props.kind === 'short') { return getShortPicture(videoId) }
  // Sharp enough for a card on a big screen
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hq720.jpg` : thumbnail
})

const badge = computed(() => {
  const { liveNow, isUpcoming, lengthSeconds, videoCount } = props.item
  if (liveNow) { return t('Video.Live') }
  if (isUpcoming) { return t('Video.Upcoming') }
  if (props.kind === 'playlist') { return videoCount ? t('Global.Counts.Video Count', { count: formatNumber(videoCount) }, videoCount) : '' }
  return lengthSeconds ? formatDurationAsTimestamp(lengthSeconds) : ''
})

const watched = computed(() => {
  const { videoId, percentWatched } = props.item
  const { watchProgress, lengthSeconds } = store.getters.getHistoryCacheById[videoId] ?? {}
  return percentWatched ?? (watchProgress > 0 && lengthSeconds > 0 ? Math.min(100, watchProgress / lengthSeconds * 100) : 0)
})

const lines = computed(() => {
  const { author, channelName, viewCount, published, liveNow, subscribers } = props.item
  const count = Number.isFinite(viewCount) && formatNumber(viewCount, { notation: 'compact' })
  const views = count && (liveNow ? t('Global.Counts.Watching Count', { count }, viewCount) : t('Global.Counts.View Count', { count }, viewCount))
  if (props.kind === 'short') { return [views].filter(Boolean) }
  if (props.kind === 'channel') { return subscribers ? [t('Global.Counts.Subscriber Count', { count: formatNumber(subscribers, { notation: 'compact' }) }, subscribers)] : [] }

  const date = published && !liveNow ? getRelativeTimeFromDate(published) : ''
  return [author ?? channelName, [views, date].filter(Boolean).join(' • ')].filter(Boolean)
})

watchEffect(() => {
  const { videoId, title } = props.item
  if (props.kind === 'video') { rememberVideo(videoId, { title, views: lines.value.join(' • '), picture: picture.value }) }
})

function open() {
  const { videoId, playlistId, id, path } = props.item
  switch (props.kind) {
    case 'video':
      router.push({ path: `/watch/${videoId}`, query: props.playlistId ? { playlistId: props.playlistId, playlistType: 'account' } : {} })
      break
    case 'short':
      router.push(`/shorts/${videoId}`)
      break
    case 'playlist':
      router.push(`/playlist/${playlistId}`)
      break
    case 'channel':
      router.push(`/channel/${id}`)
      break
    default:
      router.push(path)
  }
}

const prepared = computed(() => preparedVideos.get(props.item.videoId))

/** A long press lets the video wait in the background as long as YouTube wants @param {Event} event */
async function prepare(event) {
  const { videoId, liveNow, isUpcoming } = props.item
  if (!videoId || liveNow || isUpcoming) { return }
  event.preventDefault()
  try {
    await prepareVideo(videoId, loadVideo)
  } catch (error) {
    console.warn('The video could not be prepared', error)
    showToast(t('App.The video could not be prepared'))
  }
}

/** The menu key, which not every remote has */
function openMenu() {
  if (props.item.videoId) { openCardMenu(props.item) }
}
</script>

<style scoped>
.card {
  color: #aaa;
  display: flex;
  flex: none;
  flex-direction: column;
  inline-size: var(--card);
}

.picture {
  aspect-ratio: 16 / 9;
  background: #272727;
  border-radius: 1.8rem;
  box-sizing: border-box;
  display: block;
  inline-size: 100%;
  margin-block-end: 2rem;
  position: relative;
}

.card:focus .picture {
  outline: 0.8rem solid #f1f1f1;
}

.picture img {
  block-size: 100%;
  border-radius: inherit;
  inline-size: 100%;
  inset: 0;
  object-fit: cover;
  position: absolute;
}

.short .picture {
  aspect-ratio: 306 / 457;
}

.channel {
  align-items: center;
}

.channel .picture {
  aspect-ratio: 1;
  border-radius: 50%;
}

.channel .title,
.channel .line {
  text-align: center;
}

.playlist .picture::before,
.playlist .picture::after {
  background: #717171;
  border-radius: 1.8rem 1.8rem 0 0;
  content: '';
  inset: -1rem 3% auto;
  block-size: 3rem;
  position: absolute;
  z-index: -1;
}

.playlist .picture::before {
  background: #4d4d4d;
  inset: -2rem 6% auto;
}

.tile .picture {
  aspect-ratio: 312 / 174;
  margin: 0;
}

.name {
  color: #fff;
  font: 700 3.6rem/4rem Roboto, sans-serif;
  inset: auto 2.4rem 2rem;
  position: absolute;
}

.badge {
  background: rgb(0 0 0 / 80%);
  border-radius: 0.8rem;
  color: #fff;
  font: 500 2.4rem/3.6rem Roboto, sans-serif;
  inset: auto 1.2rem 1.2rem auto;
  padding-inline: 1rem;
  position: absolute;
}

.badge.prepared {
  inset: auto auto 1.2rem 1.2rem;
}

.badge.live {
  background: #c00;
}

.watched {
  background: #f03;
  block-size: 0.8rem;
  border-end-start-radius: 1.8rem;
  inset: auto auto 0 0;
  position: absolute;
}

.title {
  -webkit-box-orient: vertical;
  display: -webkit-box;
  font: 700 3.2rem/4rem Roboto, sans-serif;
  -webkit-line-clamp: 2;
  margin-block-end: 0.8rem;
  max-inline-size: 100%;
  overflow: hidden;
  overflow-wrap: anywhere;
}

.card:focus .title {
  color: #f1f1f1;
}

.line {
  font: 400 2.4rem/3.4rem Roboto, sans-serif;
  max-inline-size: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
