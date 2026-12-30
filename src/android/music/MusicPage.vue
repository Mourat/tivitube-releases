<template>
  <div class="musicPage">
    <nav
      v-if="chips.length > 0"
      class="chips"
    >
      <button
        v-for="chip in chips"
        :key="chip.title"
        class="chip"
        type="button"
        :aria-pressed="chip.isSelected"
        @click="router.replace(chip.to)"
      >
        {{ chip.title }}
      </button>
    </nav>
    <section
      v-if="isHome"
      class="musicShelf"
    >
      <div class="shelfHead">
        <h2>{{ t('App.My playlists') }}</h2>
        <button
          v-if="isSignedIn"
          class="shelfMore"
          type="button"
          @click="isNamingPlaylist = true"
        >
          {{ t('App.New playlist') }}
        </button>
      </div>
      <SignInHint v-if="!isSignedIn && ownPlaylists.length === 0" />
      <div
        v-else-if="ownPlaylists.length > 0"
        class="cardRow"
      >
        <MusicItem
          v-for="playlist in ownPlaylists"
          :key="playlist.to"
          :item="playlist"
          is-card
        />
      </div>
      <p
        v-else
        class="offlineNote"
      >
        {{ t('App.No music playlists') }}
      </p>
    </section>
    <header
      v-if="page?.header"
      class="musicHeader"
      :class="{ artist: page.header.isArtist }"
    >
      <img
        v-if="page.header.picture"
        class="headerPicture"
        :src="resizePicture(page.header.picture, 720)"
        alt=""
      >
      <h1 dir="auto">
        {{ page.header.title }}
      </h1>
      <RouterLink
        v-if="page.header.artistId"
        class="headerArtist"
        :to="pageAddress({ browseId: page.header.artistId })"
        dir="auto"
      >
        {{ page.header.artist }}
      </RouterLink>
      <p v-if="page.header.subtitle">
        {{ page.header.subtitle }}
      </p>
      <div
        v-if="songs.length > 0"
        class="headerButtons"
      >
        <PlayButton
          :from="id"
          @play="playAll(false)"
        />
        <button
          class="headerButton"
          type="button"
          @click="playAll(true)"
        >
          <FontAwesomeIcon :icon="['fas', 'random']" />
          {{ t('App.Shuffle') }}
        </button>
        <button
          v-if="page.header.mix && page.header.isArtist"
          class="headerButton"
          type="button"
          @click="startMix"
        >
          {{ t('App.Mix') }}
        </button>
      </div>
      <button
        v-if="page.header.description"
        class="description"
        type="button"
        :aria-expanded="isWhole"
        @click="isWhole = !isWhole"
      >
        <span dir="auto">{{ page.header.description }}</span>
      </button>
    </header>
    <section
      v-for="(shelf, index) in shelves"
      :key="index"
      class="musicShelf"
    >
      <div
        v-if="shelf.title"
        class="shelfHead"
      >
        <h2 dir="auto">
          {{ shelf.title }}
        </h2>
        <RouterLink
          v-if="shelf.more"
          class="shelfMore"
          :to="pageAddress(shelf.more)"
        >
          {{ t('App.Show all') }}
        </RouterLink>
      </div>
      <!-- The cards that come later must not move the results below -->
      <div :class="[shelf.isRow ? (isSongs(shelf) ? 'songColumns' : 'cardRow') : hasCards(shelf) ? 'cardGrid' : 'rowList', { filling: shelf.isFilling }]">
        <MusicItem
          v-for="(item, number) in shelf.items"
          :key="number"
          :item="item"
          :is-card="shelf.isRow ? !isSongs(shelf) : hasCards(shelf)"
          @play="play(shelf, item)"
        />
      </div>
    </section>
    <FtLoader v-if="isLoading" />
    <div
      v-else-if="error || shelves.length === 0"
      class="musicMessage"
    >
      <p>{{ error || t('App.Nothing found') }}</p>
      <button
        v-if="error"
        class="headerButton"
        type="button"
        @click="load"
      >
        {{ t('App.Retry') }}
      </button>
    </div>
    <FtAutoLoadNextPageWrapper
      v-if="continuation && !isLoading && !isLoadingMore"
      :ahead="1"
      @load-next-page="loadMore"
    />
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'

import FtAutoLoadNextPageWrapper from '../../renderer/components/FtAutoLoadNextPageWrapper.vue'
import FtLoader from '../../renderer/components/FtLoader/FtLoader.vue'
import MusicItem from './MusicItem.vue'
import PlayButton from './PlayButton.vue'
import SignInHint from './SignInHint.vue'

import { isNamingPlaylist, pageAddress } from './addresses'
import { isSongs, songsOf, useMusicPage } from './page'
import { resizePicture } from './parse'

const props = defineProps({
  id: {
    type: String,
    default: ''
  },
  params: {
    type: String,
    default: undefined
  },
  query: {
    type: String,
    default: ''
  },
  /** Of the search */
  kind: {
    type: String,
    default: undefined
  }
})

const { t } = useI18n()
const router = useRouter()
const {
  chips, continuation, error, isHome, isLoading, isLoadingMore, isSignedIn, load, loadMore, ownPlaylists, page, play, playAll, shelves, songs, startMix
} = useMusicPage(props)

const isWhole = ref(false)
watch(props, () => { isWhole.value = false })

/** @param {import('./parse').Shelf} shelf */
const hasCards = (shelf) => props.id !== '' && !shelf.isRow && songsOf(shelf).length === 0
</script>
