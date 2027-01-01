import { buildSabrFormat } from 'googlevideo/utils'
import { markRaw } from 'vue'

import store from '../../store/index'
import { addChoice, chooseFormats } from './choose-formats'
import { buildFormatId, createMediaSegmentIndex } from './SabrManifestParser'
import { createSabrSession, requestEarly } from './SabrSchemePlugin'

/** @see import('./choose-formats').Choice */
const CHOICE = 'formatChoice'
const getChoice = () => JSON.parse(localStorage.getItem(CHOICE))

/** @type {WeakMap<object, import('../../views/Watch/Watch').SabrData>} */
const started = new WeakMap()

/** @param {import('youtubei.js').IParsedResponse} videoInfo */
export const hasSabr = (videoInfo) => !!(videoInfo.streaming_data?.server_abr_streaming_url &&
  videoInfo.player_config.media_common_config.media_ustreamer_request_config)

/** The other way: each format is a file with an address of its own. The offline checks answer so @param {import('youtubei.js').IParsedResponse} videoInfo */
export const hasAddresses = (videoInfo) => !hasSabr(videoInfo) && !!videoInfo.streaming_data?.adaptive_formats[0]?.url

/**
 * For what loads a whole track: a download, the sound for a translation
 * @param {import('youtubei.js').IParsedResponse} videoInfo whose formats have addresses of their own
 * @returns {{ formats: (import('googlevideo/shared-types').SabrFormat & { url: string })[] }} like `SabrData`, without an address for all
 */
export const getFiles = (videoInfo) => ({
  formats: videoInfo.streaming_data.adaptive_formats.map(format => ({ ...buildSabrFormat(format), url: format.url }))
})

/**
 * @param {import('youtubei.js').IParsedResponse} videoInfo
 * @param {string} poToken
 * @param {import('../../views/Watch/Watch').SabrData['clientInfo']} clientInfo
 * @returns {import('../../views/Watch/Watch').SabrData}
 */
export function getSabrData(videoInfo, poToken, clientInfo) {
  if (started.has(videoInfo)) { return started.get(videoInfo) }

  const url = new URL(videoInfo.streaming_data.server_abr_streaming_url)
  url.searchParams.set('alr', 'yes')
  url.searchParams.set('cpn', videoInfo.cpn)

  return {
    url: url.toString(),
    poToken,
    ustreamerConfig: videoInfo.player_config.media_common_config.media_ustreamer_request_config.video_playback_ustreamer_config,
    clientInfo,
    formats: videoInfo.streaming_data.adaptive_formats.map(buildSabrFormat)
  }
}

/**
 * @param {import('youtubei.js').IParsedResponse} videoInfo
 * @returns {Pick<import('./SabrManifestParser').SabrManifest, 'duration' | 'formats'>}
 */
export function getSabrFormats({ streaming_data: { adaptive_formats: formats } }) {
  return {
    // Different formats have different durations and
    // use of slightly longer duration in PresentationTimeline causes player to stuck at the end
    duration: Math.min(...formats.map(f => f.approx_duration_ms)) / 1000,
    formats: formats.map((format) => ({
      itag: format.itag,
      lastModified: format.last_modified_ms,
      mimeType: format.mime_type,
      xtags: format.xtags,
      bitrate: format.bitrate,
      initRange: format.init_range,
      indexRange: format.index_range,
      width: format.width,
      height: format.height,
      frameRate: format.fps,
      quality: format.quality,
      language: format.language,
      audioSampleRate: format.audio_sample_rate,
      audioChannels: format.audio_channels,
      isDrc: format.is_drc,
      isVoiceBoost: format.is_vb,
      isOriginal: format.is_original,
      isDubbed: format.is_dubbed,
      isAutoDubbed: format.is_auto_dubbed,
      isDescriptive: format.is_descriptive,
      isSecondary: format.is_secondary,
      spatialAudio: !!format.spatial_audio_type,
      label: format.audio_track?.display_name,
      colorTransferCharacteristics: format.color_info?.transfer_characteristics,
      colorPrimaries: format.color_info?.primaries
    }))
  }
}

/** @param {shaka.extern.Track | undefined} track the one that plays */
export function rememberFormats(track) {
  if (track?.originalAudioId && track.videoCodec) { localStorage.setItem(CHOICE, JSON.stringify(addChoice(getChoice(), track))) }
}

/**
 * Loads the first seconds before there is a player. The player then sends these requests no more.
 * Does nothing when it is not clear what the player will choose.
 * @param {{ info: import('youtubei.js').IParsedResponse, poToken: string, clientInfo: object }} video
 * @returns {Promise<true | undefined>} true: loaded
 */
export async function loadSabrStart({ info, poToken, clientInfo }) {
  if (started.has(info) || !poToken || info.playability_status.status !== 'OK' || info.basic_info.is_live || !hasSabr(info)) { return }

  const { duration, formats } = getSabrFormats(info)
  const quality = store.getters.getDefaultQuality
  // "auto" is 720 in the player too
  const chosen = chooseFormats(formats, quality === 'auto' ? 720 : Number(quality), getChoice())
  if (!chosen) { return }

  const sabrData = getSabrData(info, poToken, clientInfo)
  const session = sabrData.session = markRaw(createSabrSession(sabrData))
  started.set(info, sabrData)

  const ids = chosen.map(buildFormatId)
  const engine = { request: (_type, { uris: [uri] }) => ({ promise: requestEarly(session, uri, ids) }) }
  await Promise.all(chosen.map(async (format, i) => {
    const stream = { type: i === 0 ? 'audio' : 'video', originalId: ids[i], mimeType: format.mimeType.split(';', 1)[0] }
    const index = await createMediaSegmentIndex(format, stream, { getDuration: () => duration }, engine)
    await requestEarly(session, index.get(0).getUris()[0], ids)
  }))
  return true
}
