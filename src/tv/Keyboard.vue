<template>
  <div
    class="keyboard"
    data-column
  >
    <div data-row>
      <div
        class="letters"
        data-grid="7"
      >
        <button
          v-for="letter in letters"
          :key="letter"
          type="button"
          @click="emit('type', letter)"
        >
          {{ letter }}
        </button>
      </div>
      <div
        class="extra"
        data-column
      >
        <button
          v-for="{ sign, icon, label, act } in extra"
          :key="label"
          type="button"
          :aria-label="label"
          @click="act"
        >
          <FontAwesomeIcon
            v-if="icon"
            :icon="['fas', icon]"
          />
          {{ sign }}
        </button>
      </div>
    </div>
    <div
      class="words"
      data-row
    >
      <button
        v-if="!only"
        type="button"
        @click="emit('type', ' ')"
      >
        {{ t('App.TV.Space') }}
      </button>
      <button
        type="button"
        @click="emit('clear')"
      >
        {{ t('App.TV.Clear') }}
      </button>
      <button
        type="button"
        @click="emit('search')"
      >
        {{ action || t('App.TV.Search') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const LETTERS = {
  latin: 'abcdefghijklmnopqrstuvwxyz\'-',
  russian: 'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
  signs: '1234567890&#()@!?:.,/"+-_%'
}

const props = defineProps({
  /** The only signs that can be typed. Empty: any text */
  only: {
    type: String,
    default: ''
  },
  /** The name of the last button */
  action: {
    type: String,
    default: ''
  }
})

const emit = defineEmits(['type', 'erase', 'clear', 'search'])

const { t, locale } = useI18n()
const alphabet = ref(locale.value === 'ru' ? 'russian' : 'latin')
const hasSigns = ref(false)
const letters = computed(() => [...props.only || LETTERS[hasSigns.value ? 'signs' : alphabet.value]])

const extra = computed(() => [
  { icon: 'arrow-left', label: t('App.TV.Erase'), act: () => emit('erase') },
  { sign: hasSigns.value ? 'abc' : '&123', label: t('App.TV.Signs'), act: () => { hasSigns.value = !hasSigns.value } },
  {
    icon: 'globe',
    label: t('App.TV.Alphabet'),
    act: () => {
      hasSigns.value = false
      alphabet.value = alphabet.value === 'latin' ? 'russian' : 'latin'
    }
  }
].slice(0, props.only ? 1 : 3))
</script>

<style scoped>
.keyboard {
  inline-size: 56rem;
  inset: 10rem auto auto 57.6rem;
  position: absolute;
}

.keyboard > div:first-child {
  display: flex;
  gap: 1.8rem;
}

.letters {
  align-content: start;
  min-block-size: 33rem;
  display: grid;
  grid-template-columns: repeat(7, 6.6rem);
}

.keyboard button {
  block-size: 6.6rem;
  border-radius: 1.2rem;
  font: 500 3rem/6.6rem Roboto, sans-serif;
  text-align: center;
}

.keyboard button:focus {
  background: #f1f1f1;
  color: #0f0f0f;
}

.extra {
  display: flex;
  flex-direction: column;
  inline-size: 8rem;
}

.extra svg {
  block-size: 3rem;
  inline-size: 3rem;
  vertical-align: middle;
}

.words {
  display: flex;
  gap: 1.8rem;
  margin-block-start: 1.8rem;
}

.words button {
  background: #272727;
  flex: 1;
  font-size: 2.6rem;
}
</style>
