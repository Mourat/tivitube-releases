/** Choices that stand both in the settings of the app and beside the video */

import { LIVE_VOICE } from '../renderer/helpers/player/voice-languages'
import i18n from '../renderer/i18n/index'
import store from '../renderer/store/index'

const { t } = i18n.global

export const sponsorOption = () => ({
  label: t('App.TV.Skip sponsors'),
  note: t('App.TV.Skip sponsors hint'),
  icon: 'forward',
  isChosen: store.getters.getUseSponsorBlock,
  choose: () => store.dispatch('updateUseSponsorBlock', !store.getters.getUseSponsorBlock)
})

/**
 * @param {'off' | 'yandex' | 'live'} mode
 * @param {string} to the language of the voice
 * @param {string} status
 * @param {(mode: 'off' | 'yandex' | 'live') => void} choose
 */
export function voiceOptions(mode, to, status, choose) {
  return [['off', t('App.Original sound')], ['yandex', t('App.Yandex translation')], to === LIVE_VOICE && ['live', t('App.Yandex live voices')]].filter(Boolean).map(([value, label]) => ({
    label,
    note: value === mode && value !== 'off' ? status : '',
    isChosen: value === mode,
    choose: () => choose(value)
  }))
}

/** @param {ReturnType<typeof import('../renderer/helpers/player/voice-over').useVoiceOver>['state']} state */
export function voiceStatus(state) {
  switch (state.status) {
    case 'loading':
      return t('App.Voice-over loading')
    case 'waiting':
      return t('App.Voice-over waiting')
    case 'failed':
      return t('App.Translation failed')
    case 'noSound':
      return t('App.Voice-over no sound', { refusal: state.refusal })
    case 'silent':
      return t('App.Voice-over no answer', { refusal: state.refusal && ` (${state.refusal})` })
    case 'same':
      return t('App.Voice-over same language')
    case 'unavailable':
      return t('App.Voice-over unavailable')
    case 'playing':
      if (state.isLive) { return t('App.Voice-over live') }
      if (state.awaitsLive) { return t('App.Voice-over live waiting') }
      if (state.isAccountRefused) { return t('App.Voice-over account refused') }
      return state.needsAccount ? t('App.Voice-over needs account') : t('App.Voice-over ordinary')
    default:
      return t('App.TV.Off')
  }
}
