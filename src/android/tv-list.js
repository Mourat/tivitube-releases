import { qualityOf } from '../renderer/helpers/player/shown-quality.js'

/** What a TV with Google Cast gets to read: the formats that each of them plays, and the list of the pieces (MPEG-DASH) */

const isPlain = ({ isDrc, isVoiceBoost, isDubbed, isAutoDubbed, isDescriptive, isSecondary }) =>
  !(isDrc || isVoiceBoost || isDubbed || isAutoDubbed || isDescriptive || isSecondary)
const best = (list, value) => list.reduce((a, b) => !a || value(b) > value(a) ? b : a, undefined)

/**
 * H.264 up to 1080p, which every such TV plays. YouTube has more than that only in VP9 and AV1
 * @param {import('../renderer/helpers/player/SabrManifestParser').SabrManifest['formats']} formats
 * @param {boolean} [is4k] whether the TV may get VP9 up to 2160p, without HDR
 * @returns {[object, object] | null} sound and picture
 */
export function chooseForTv(formats, is4k = false) {
  const sounds = formats.filter(({ mimeType }) => mimeType.startsWith('audio/mp4; codecs="mp4a'))
  const pictures = formats.filter(({ mimeType, width, height }) => mimeType.startsWith('video/mp4; codecs="avc1') && Math.min(width, height) <= 1080)
  const sound = best(sounds.filter(isPlain), format => format.bitrate) ?? sounds[0]
  const tall = formats.filter(({ mimeType, width, height }) => is4k && /^video\/webm; codecs="vp0?9(?:"|\.00)/.test(mimeType) &&
    qualityOf(width, height) > 1080 && Math.min(width, height) <= 2160)
  const picture = best(tall.length > 0 ? tall : pictures, ({ width, height, bitrate }) => width * height * 1e3 + bitrate / 1e6)
  return sound && picture ? [sound, picture] : null
}

const SCALE = 1_000_000

/**
 * @param {string} folder of the pieces, beside the list
 * @param {number} duration in seconds
 * @param {{ format: object, times: number[] }[]} tracks with the start of each piece, and the end of the last one
 */
export function dashList(folder, duration, tracks) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" profiles="urn:mpeg:dash:profile:isoff-live:2011" minBufferTime="PT5S" mediaPresentationDuration="PT${duration}S">
<Period id="0" start="PT0S">${tracks.map(({ format, times }, track) => {
    const [, mimeType, codecs] = /^([\w/]+); codecs="([\w.,-]+)"$/.exec(format.mimeType)
    const units = times.map(time => Math.round(time * SCALE))
    const isSound = mimeType.startsWith('audio')
    return `
<AdaptationSet id="${track}" contentType="${isSound ? 'audio' : 'video'}" mimeType="${mimeType}" segmentAlignment="true" startWithSAP="1">
<SegmentTemplate timescale="${SCALE}" startNumber="0" initialization="${folder}/${track}/init" media="${folder}/${track}/$Number$">
<SegmentTimeline>${units.slice(1).map((end, i) => `<S t="${units[i]}" d="${end - units[i]}"/>`).join('')}</SegmentTimeline>
</SegmentTemplate>
<Representation id="${format.itag}" codecs="${codecs}" bandwidth="${Math.round(format.bitrate)}" ${isSound
  ? `audioSamplingRate="${Math.round(format.audioSampleRate ?? 44100)}"`
  : `width="${format.width}" height="${format.height}" frameRate="${Math.round(format.frameRate ?? 30)}"`}/>
</AdaptationSet>`
  }).join('')}
</Period>
</MPD>`
}
