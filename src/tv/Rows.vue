<template>
  <div class="window">
    <div
      ref="page"
      class="page"
      :style="{ translate: `0 ${-offset}px` }"
      data-column
      @focusin="followFocus"
    >
      <slot />
      <section
        v-for="(row, index) in rows"
        :key="index"
        class="row"
        :class="[row.kind, { isBig: row.title && index === current }]"
        :data-index="index"
        data-row
      >
        <h2 v-if="row.title">
          <FontAwesomeIcon
            v-if="row.kind === 'short'"
            :icon="['fas', 'yt-shorts']"
          />
          {{ translateTitle(row.title) }}
        </h2>
        <div
          class="cards"
          :style="{ '--index': row.title ? positions[index] ?? 0 : 0 }"
        >
          <Card
            v-for="item in row.items"
            :key="item.videoId ?? item.playlistId ?? item.id ?? item.path"
            :item="item"
            :kind="row.kind"
            :playlist-id="playlistId"
          />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { nextTick, reactive, ref, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'

import Card from './Card.vue'

const props = defineProps({
  /** @type {import('vue').PropType<import('../renderer/helpers/api/tv-parser').TvRow[]>} */
  rows: {
    type: Array,
    required: true
  },
  /** For the rows of one playlist */
  playlistId: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['row-end', 'page-end'])

const { t, te } = useI18n()
const page = useTemplateRef('page')

/** The row with the focus, -1: what stands above the rows */
const current = ref(-1)
/** The card with the focus in each row */
const positions = reactive({})
const offset = ref(0)

/** YouTube is asked in English, so that the dates can be read. @param {string} title */
function translateTitle(title) {
  // eslint-disable-next-line @intlify/vue-i18n/no-dynamic-keys
  return te(`App.TV.Rows.${title}`) ? t(`App.TV.Rows.${title}`) : title
}

/** The page and the row move so that the focus stays in the same place */
async function followFocus({ target }) {
  const row = target.closest('.row')
  if (!row) {
    current.value = -1
    offset.value = 0
    return
  }

  const index = Number(row.dataset.index)
  const { items, continuation } = props.rows[index]
  positions[index] = [...target.parentElement.children].indexOf(target)
  current.value = index
  if (continuation && positions[index] >= items.length - 4) { emit('row-end', props.rows[index]) }
  if (index >= props.rows.length - 3) { emit('page-end') }

  // The cards of the row have their new size now
  await nextTick()
  // The first row stays where it is, what stands above it stays visible
  const first = page.value.querySelector('.row')
  offset.value = row.offsetTop - Math.min(first.offsetTop, first.offsetTop < innerHeight / 2 ? Infinity : innerHeight / 9)
}
</script>

<style scoped>
.window {
  block-size: 100%;
  overflow: clip;
  overflow-clip-margin: 1rem;
  position: relative;
}

.page {
  padding-block: 19rem 40rem;
  padding-inline-start: var(--start, 15.6rem);
  transition: translate 0.3s ease-out;
}

.row {
  --card: 52.8rem;

  margin-block-end: 6.6rem;
}

.row.isBig {
  --card: 72rem;
}

.row.short {
  --card: 30.6rem;
}

.row.channel {
  --card: 29.7rem;
}

.row.tile {
  --card: 31.2rem;
}

/* Lines of three */
.row:not(:has(h2), .tile) {
  --card: var(--grid-card, 52.8rem);
}

h2 {
  align-items: center;
  color: #aaa;
  display: flex;
  font: 500 3rem/3.6rem Roboto, sans-serif;
  gap: 1.2rem;
  margin: 0 0 2.4rem;
}

.row:focus-within h2 {
  color: #f1f1f1;
}

.cards {
  display: flex;
  gap: 3.6rem;
  inline-size: max-content;
  transition: translate 0.25s ease-out;
  translate: calc(var(--index) * -1 * (var(--card) + 3.6rem)) 0;
}
</style>
