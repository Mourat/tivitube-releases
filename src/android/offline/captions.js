/**
 * The subtitles of a saved video: in the language of the video and in that of the user.
 * This file has no imports, so that the tests can use it.
 */

/** @typedef {[from: number, to: number, text: string]} Cue in milliseconds */
/** @typedef {{ label: string, language: string, cues: Cue[] }} Captions as they are kept, the language of the user first */

const main = (language) => language.split('-')[0]
/** Subtitles that a person wrote come before those that YouTube has heard */
const best = (tracks) => tracks.find(({ kind }) => kind !== 'asr') ?? tracks[0]

/**
 * @param {{ caption_tracks?: { base_url: string, name: { text: string }, language_code: string, kind?: string }[], translation_languages?: { language_code: string, language_name: { text: string } }[] } | undefined} captions as YouTube has them
 * @param {string} locale of the user
 * @returns {{ url: string, label: string, language: string, translation?: string }[]} `translation`: the name of the language, when YouTube has to translate
 */
export function chooseCaptions(captions, locale) {
  const tracks = captions?.caption_tracks ?? []
  if (tracks.length === 0) { return [] }
  const find = (language) => best(tracks.filter(track => main(track.language_code) === main(language)))
  // What YouTube has heard tells the language of the video
  const heard = tracks.find(({ kind }) => kind === 'asr')
  const original = heard ? find(heard.language_code) : tracks[0]
  const own = find(locale)

  const addressOf = (track, translateTo) => {
    const url = new URL(track.base_url)
    // As "vtt" YouTube repeats each line of what it has heard, and refuses to translate
    url.searchParams.set('fmt', 'srt')
    if (translateTo) { url.searchParams.set('tlang', translateTo) }
    return url.href
  }
  const asIs = (track) => ({ url: addressOf(track), label: track.name.text, language: track.language_code })
  if (own) { return own === original ? [asIs(own)] : [asIs(own), asIs(original)] }

  const target = captions.translation_languages?.find(({ language_code: code }) => main(code) === main(locale))
  if (!target) { return [asIs(original)] }
  return [
    { url: addressOf(original, target.language_code), label: original.name.text, language: target.language_code, translation: target.language_name.text },
    asIs(original)
  ]
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'", lrm: '', rlm: '' }
const TIMES = /(?:(\d+):)?(\d\d):(\d\d)[.,](\d{3}) --> (?:(\d+):)?(\d\d):(\d\d)[.,](\d{3})/
const milliseconds = (hours = 0, minutes, seconds, rest) => ((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000 + Number(rest)

/** @param {string} text SRT, or VTT from Invidious @returns {Cue[]} one after another: a track of an mp4 cannot show two at once */
export function readCues(text) {
  const cues = text.replaceAll('\r', '').split(/\n\n+/).flatMap((block) => {
    const lines = block.split('\n')
    const at = lines.findIndex(line => TIMES.test(line))
    if (at === -1) { return [] }
    const times = TIMES.exec(lines[at])
    const spoken = lines.slice(at + 1).join('\n').replaceAll(/<[^>]*>/g, '').replaceAll(/&(#?\w+);/g, (all, name) => ENTITIES[name] ?? all).trim()
    return spoken ? [[milliseconds(...times.slice(1, 5)), milliseconds(...times.slice(5, 9)), spoken]] : []
  }).sort((a, b) => a[0] - b[0])
  return cues.map(([from, to, spoken], i) => [from, Math.min(to, cues[i + 1]?.[0] ?? to), spoken]).filter(([from, to]) => to > from)
}

const time = (value) => [value / 3_600_000, value / 60_000 % 60, value / 1000 % 60].map(part => String(Math.floor(part)).padStart(2, '0')).join(':') + `.${String(value % 1000).padStart(3, '0')}`

/** For the player of the app @param {Cue[]} cues */
export const toVtt = (cues) => ['WEBVTT', ...cues.map(([from, to, text]) => `${time(from)} --> ${time(to)}\n${text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll(/\n+/g, '\n')}`)].join('\n\n')
