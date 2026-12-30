import { reactive } from 'vue'

import i18n from '../../i18n/index'
import store from '../../store/index'
import { loadSound } from '../downloads'
import { showToast } from '../utils'
import { setGain } from './sound'

const SYNC_INTERVAL = 500
const MAX_DRIFT = 0.4
/** The limit of the service */
const MAX_DURATION = 4 * 60 * 60
const MAX_CHECKS = 40
const RETRY_PAUSE = 2000
const VIDEO_EVENTS = ['play', 'playing', 'pause', 'waiting', 'seeking', 'ratechange', 'volumechange']

/** The translations that Yandex is asked for, by video, voice and languages. They go on when another video is opened @type {Map<string, Promise<boolean>>} */
const orders = new Map()
const orderKey = ({ videoId, isLive, from, to }) => [videoId, isLive, from, to].join(' ')

/** The page of a video loads anew when it comes back from a TV, and the voice stays */
export const fromTv = { videoId: '', mode: 'off', from: '', to: '' }

/**
 * Yandex voice-over: a second player plays the translated voice along with the video, over its quieter own sound.
 * @param {() => HTMLVideoElement | undefined} getVideo the element changes when the player starts again
 * @param {() => string} getTitle
 * @param {() => import('../../views/Watch/Watch').SabrData | null} getSabrData the way to the sound that Yandex needs for a new translation
 * @param {() => {expectTvVoice: () => void, setTvVoice: (videoId: string, url: string | null) => Promise<void>} | null} getTv while a TV plays the video, it gets the voice
 */
export function useVoiceOver(getVideo, getTitle, getSabrData, getTv = () => null) {
  /**
   * `silent`: Yandex did not answer or refused the address of the person, `refusal` has the step and its answer
   * @type {{status: 'off' | 'loading' | 'waiting' | 'playing' | 'same' | 'unavailable' | 'failed' | 'silent', isLive: boolean, needsAccount: boolean, isAccountRefused: boolean, awaitsLive: boolean, refusal: string}}
   */
  const state = reactive({ status: 'off', isLive: false, needsAccount: false, isAccountRefused: false, awaitsLive: false, refusal: '' })

  /** @type {HTMLAudioElement | null} */
  let voice = null
  let voiceFile = ''
  /** @type {HTMLVideoElement | undefined} */
  let video
  let syncTimer = null
  let requestTimer = null
  /** Changed by every start and stop, so that an old answer is dropped */
  let run = 0

  /**
   * @param {{videoId: string, duration: number, from: string, to: string}} video `from` is empty when Yandex has to find out the language
   * @param {'off' | 'yandex' | 'live'} mode
   */
  function start(video, mode) {
    stop()

    if (mode === 'off') {
      getTv()?.setTvVoice(video.videoId, null)
      return
    }
    if (!(video.duration > 0 && video.duration <= MAX_DURATION)) {
      state.status = 'unavailable'
      return
    }

    state.status = 'loading'
    getTv()?.expectTvVoice()
    request(run, { ...video, isLive: mode === 'live' })
  }

  /**
   * Asks Yandex for a translation that nobody has yet
   * @param {{videoId: string, duration: number, isLive: boolean, from: string, to: string}} video
   * @param {import('../../views/Watch/Watch').SabrData} sabrData
   */
  function order(video, sabrData) {
    const title = getTitle()
    const result = loadSound(video.videoId, sabrData)
      .then(audio => waitForYandex({ ...video, title, audio }))
      .catch(error => {
        console.error('Yandex did not get the sound', error)
        showToast(i18n.global.t('App.Translation failed'))
        return false
      })
      .finally(() => orders.delete(orderKey(video)))
    orders.set(orderKey(video), result)
    return result
  }

  /** @param {{videoId: string, duration: number, isLive: boolean, from: string, to: string, title: string, audio?: Uint8Array}} order */
  function waitForYandex({ title, ...order }) {
    const { t } = i18n.global
    return window.ftElectron.orderTranslation({
      ...order,
      texts: { title, ready: t('App.Translation ready'), failed: t('App.Translation failed'), waiting: t('App.Translation waiting') }
    })
  }

  /**
   * @param {number} currentRun
   * @param {{videoId: string, duration: number, isLive: boolean, from: string, to: string}} video
   * @param {Promise<boolean>} result
   */
  async function follow(currentRun, video, result) {
    // The ordinary voice may play until the live ones are ready
    if (!voiceFile) { state.status = 'waiting' }
    await result
    if (currentRun === run) { request(currentRun, video, { mayOrder: false }) }
  }

  /**
   * @param {number} currentRun
   * @param {{videoId: string, duration: number, isLive: boolean, from: string, to: string}} video
   * @param {{checks?: number, mayOrder?: boolean, isRetry?: boolean}} [options] one order for each choice of a voice
   */
  async function request(currentRun, video, { checks = 0, mayOrder = true, isRetry = false } = {}) {
    let translation
    try {
      translation = await window.ftElectron.translateVideo(video)
    } catch (error) {
      console.error('No voice-over', error)
      if (currentRun !== run) { return }

      if (!isRetry) {
        requestTimer = setTimeout(() => request(currentRun, video, { checks, mayOrder, isRetry: true }), RETRY_PAUSE)
      } else if (!voiceFile) {
        state.status = 'silent'
        // For example "translate 403 Forbidden, with the account 403"
        state.refusal = error.message.match(/(\w+) answered (.+)/)?.slice(1).join(' ') ?? ''
      }
      return
    }
    if (currentRun !== run) { return }

    state.needsAccount = translation.needsAccount
    state.isAccountRefused = translation.isAccountRefused ?? false
    if (translation.language === video.to) {
      state.status = 'same'
      return
    }
    if (translation.url) {
      play(translation.url, video.videoId)
      state.isLive = translation.isLive
    }

    const sabrData = translation.canOrder && mayOrder ? getSabrData() : null
    const known = orders.get(orderKey(video))
    state.awaitsLive = video.isLive && !!(known || sabrData || translation.isLater)
    if (known || sabrData) {
      follow(currentRun, video, known ?? order(video, sabrData))
    } else if (!voiceFile && translation.isLater) {
      follow(currentRun, video, waitForYandex({ ...video, title: getTitle() }))
    } else if (translation.isLater && checks < MAX_CHECKS) {
      const pause = Math.max(10, Math.min(translation.remaining, 60))
      requestTimer = setTimeout(() => request(currentRun, video, { checks: checks + 1, mayOrder }), pause * 1000)
    } else if (!voiceFile) {
      state.status = translation.hasFailed || !mayOrder ? 'failed' : 'unavailable'
    }
  }

  /**
   * @param {string} url
   * @param {string} videoId
   */
  function play(url, videoId) {
    // The rest is a signature, new in every answer
    const file = url.split('?')[0]
    if (file === voiceFile) { return }

    voiceFile = file
    const tv = getTv()
    if (tv) {
      giveToTv(run, tv.setTvVoice(videoId, url))
      return
    }
    voice ??= createVoice()
    voice.src = url
    sync()
  }

  async function giveToTv(currentRun, isGiven) {
    try {
      await isGiven
      if (currentRun === run) { state.status = 'playing' }
    } catch (error) {
      console.error('The TV got no voice-over', error)
      if (currentRun !== run) { return }
      stop()
      state.status = 'silent'
    }
  }

  function createVoice() {
    const audio = new Audio()
    audio.preload = 'auto'
    audio.addEventListener('canplay', () => {
      if (audio !== voice) { return }
      state.status = 'playing'
      sync()
    })
    audio.addEventListener('error', () => {
      if (audio !== voice) { return }
      console.error('The voice-over does not play', audio.error)
      stop()
      state.status = 'silent'
    })
    return audio
  }

  function followVideo() {
    const current = getVideo()
    if (current === video) { return }

    VIDEO_EVENTS.forEach(event => {
      video?.removeEventListener(event, sync)
      current?.addEventListener(event, sync)
    })
    video = current
  }

  /** Follow the video: its pause, position, speed and volume */
  function sync() {
    clearTimeout(syncTimer)
    if (!voice) { return }

    followVideo()
    syncTimer = setTimeout(sync, SYNC_INTERVAL)
    if (!video || state.status !== 'playing') { return }

    setGain(video, 'voiceOver', store.getters.getVoiceOverOriginalVolume / 100)
    voice.volume = video.muted ? 0 : video.volume * store.getters.getVoiceOverVolume / 100
    voice.playbackRate = video.playbackRate

    // The voice can be shorter than the video
    const isInside = !(video.currentTime >= voice.duration)
    // While the voice loads, its position stands still
    if (isInside && !voice.seeking && Math.abs(voice.currentTime - video.currentTime) > MAX_DRIFT) {
      voice.currentTime = video.currentTime
    }

    const isPlaying = isInside && !video.paused && !video.seeking && video.readyState > 2
    if (isPlaying && voice.paused) {
      voice.play().catch(() => { /* paused again before it started */ })
    } else if (!isPlaying && !voice.paused) {
      voice.pause()
    }
  }

  function stop() {
    run++
    clearTimeout(syncTimer)
    clearTimeout(requestTimer)
    Object.assign(state, { status: 'off', isLive: false, needsAccount: false, isAccountRefused: false, awaitsLive: false, refusal: '' })
    voiceFile = ''

    if (voice) {
      voice.pause()
      voice.removeAttribute('src')
      voice.load()
      voice = null
    }
    if (video) {
      VIDEO_EVENTS.forEach(event => video.removeEventListener(event, sync))
      setGain(video, 'voiceOver', 1)
      video = undefined
    }
  }

  return { state, start, stop }
}
