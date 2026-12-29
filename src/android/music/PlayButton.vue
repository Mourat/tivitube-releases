<template>
  <button
    class="headerButton filled"
    type="button"
    @click="isHere ? togglePlay() : $emit('play')"
  >
    <FontAwesomeIcon :icon="['fas', isHere && isGoing ? 'pause' : 'play']" />
    {{ isHere && isGoing ? $t('App.Pause') : $t('App.Play') }}
  </button>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed } from 'vue'

import { isGoing, music, song, togglePlay } from './player'

const props = defineProps({
  /** The page of the list, as playSongs() got it */
  from: {
    type: String,
    required: true
  }
})
defineEmits(['play'])

/** The songs of this page play, or wait after a pause */
const isHere = computed(() => !!song.value && music.from === props.from)
</script>
