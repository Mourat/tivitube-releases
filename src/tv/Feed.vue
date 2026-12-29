<template>
  <Rows
    :rows="rows"
    @row-end="loadRow"
    @page-end="loadPage"
  >
    <slot :channel="channel" />
    <span
      v-if="isLoading"
      class="spinner"
    />
    <div
      v-else-if="rows.length === 0"
      class="hint"
      data-column
    >
      {{ hasFailed ? t('App.Load error') : t('App.Empty') }}
      <button
        v-if="hasFailed"
        class="pill"
        type="button"
        @click="load"
      >
        {{ t('App.Retry') }}
      </button>
    </div>
  </Rows>
</template>

<script setup>
import { nextTick, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'

import Rows from './Rows.vue'

import { getTvRows } from '../renderer/helpers/api/account'
import { focusIn } from './focus'
import { toLines } from './lines'

const props = defineProps({
  /** One of TV_PAGES or a channel */
  id: {
    type: String,
    required: true
  },
  /** For a page that YouTube does not have in one answer @type {import('vue').PropType<() => Promise<{ rows: object[] }>>} */
  ask: {
    type: Function,
    default: null
  }
})

const { t } = useI18n()

const rows = ref([])
const channel = shallowRef(null)
const isLoading = ref(true)
const hasFailed = ref(false)
let continuation = null
/** What is being asked for now: the page or its rows */
const waiting = new Set()

watch(() => props.id, load, { immediate: true })

async function load() {
  const { id } = props
  isLoading.value = true
  hasFailed.value = false
  rows.value = []
  continuation = null

  try {
    const page = await (props.ask?.() ?? getTvRows(id))
    if (id !== props.id) { return }
    rows.value = toLines(page.rows)
    channel.value = page.channel
    continuation = page.continuation
  } catch (error) {
    console.error(error)
    if (id === props.id) { hasFailed.value = true }
  }
  if (id !== props.id) { return }
  isLoading.value = false
  await nextTick()
  // The search had the focus only while there was no video
  if (document.activeElement?.matches('main .search')) { focusIn(document.querySelector('main .row')) }
}

/** One request at a time for each part. An error is tried again with the next key */
async function once(key, work) {
  if (waiting.has(key)) { return }
  waiting.add(key)
  try { await work() } catch (error) { console.error(error) }
  waiting.delete(key)
}

const loadPage = () => once('page', async () => {
  const { id } = props
  if (!continuation) { return }

  const page = await getTvRows(id, continuation)
  if (id !== props.id) { return }
  continuation = page.continuation
  rows.value.push(...toLines(page.rows))
})

const loadRow = (row) => once(row, async () => {
  const page = await getTvRows(props.id, row.continuation)
  const known = new Set(row.items.map(keyOf))
  row.items.push(...page.rows.flatMap(({ items }) => items).filter(item => !known.has(keyOf(item))))
  row.continuation = page.continuation
})

const keyOf = ({ videoId, playlistId, id }) => videoId ?? playlistId ?? id
</script>
