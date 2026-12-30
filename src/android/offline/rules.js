/** The parts of the offline mode that need neither a page nor a phone, see tests/offline-mode.test.mjs */

/**
 * @typedef {object} Item a video or a song that is kept on the phone, or will be
 * @property {string} id
 * @property {'video' | 'song'} kind
 * @property {'waiting' | 'loading' | 'done' | 'failed'} state
 * @property {string} title
 * @property {string} author
 * @property {string} [authorId]
 * @property {string} [authorPicture]
 * @property {string} [picture]
 * @property {string} [description]
 * @property {number} [published]
 * @property {number} [height] the most lines that the user wants
 * @property {'off' | 'yandex' | 'live'} [voice] the voice-over that the user wants
 * @property {string} [voiceFrom] the language of the video, when the user named it
 * @property {string} [voiceTo] the language of the voice, see voiceLanguageOf()
 * @property {'waiting' | 'same' | 'failed'} [voiceState] nothing when it is there, or was not asked for yet. same: the video is in this language already
 * @property {'waiting' | 'none' | 'partial' | 'failed'} [captionsState] nothing when all are there, or were not asked for yet
 * @property {boolean} [isVoiceLive] the kept one has live voices
 * @property {number} [duration] in seconds
 * @property {number} [length] in whole seconds, as YouTube tells it
 * @property {Track[]} [tracks]
 * @property {number} [loudness]
 * @property {number} [size] in bytes
 * @property {number} [tries]
 * @property {string} [error]
 * @property {string[]} [extras] which of the small files are there
 */
/** @typedef {{ mimeType: string, bitrate: number, width?: number, height?: number, frameRate?: number, audioSampleRate?: number, init: string, index: string }} Track */

/** Music playlists of the account have it before their name, so that they stand in the music and not among the videos */
const MARK = '♪'
/** @param {string} title */
export const isMusicTitle = (title) => title.startsWith(MARK)
/** @param {string} title */
export const withMark = (title) => `${MARK} ${title.trim()}`
/** @param {string} title */
export const withoutMark = (title) => isMusicTitle(title) ? title.slice(MARK.length).trim() : title

/** The first downloads have only Russian voices, and do not say so @param {Item} item */
export const voiceLanguageOf = ({ voiceTo = 'ru' }) => voiceTo

/** One video can be kept as a video and as a song @param {Pick<Item, 'id' | 'kind'>} item */
export const keyOf = ({ kind, id }) => `${kind}-${id}`

/** @param {Pick<Item, 'id' | 'kind'>} item @param {'video' | 'sound' | 'picture' | 'author' | 'voice' | 'russian' | 'captions'} part */
export const fileOf = (item, part) => `${keyOf(item)}.${{ video: 'video.mp4', sound: 'sound.mp4', picture: 'jpg', author: 'author.jpg', voice: 'mp3', russian: 'russian.m4a', captions: 'captions.json' }[part]}`

/** @param {Pick<Item, 'id' | 'kind'>} item */
export const filesOf = (item) => ['video', 'sound', 'picture', 'author', 'voice', 'russian', 'captions'].map(part => fileOf(item, part))

/** The files that belong to nothing that is ready @param {string[]} files @param {Item[]} items */
export function findOrphans(files, items) {
  const known = new Set(items.filter(({ state }) => state === 'done').flatMap(filesOf))
  return files.filter(file => !known.has(file))
}

/** Videos first: a user waits for one, and for a whole list of songs seldom @param {Item[]} items */
export const nextItem = (items) => items.find(({ kind, state }) => kind === 'video' && state === 'waiting') ??
  items.find(({ state }) => state === 'waiting')

/** @param {{ online: boolean, metered: boolean }} network @param {boolean} overMobile */
export const mayLoad = ({ online, metered }, overMobile) => online && (!metered || overMobile)

/** The best one that is not larger than the user wants. An upright video has its lines on the short side @template {{ width: number, height: number }} T @param {T[]} formats best first @param {number} height @returns {T | undefined} */
export const chooseFormat = (formats, height) => formats.find(format => linesOf(format) <= height) ?? formats.at(-1)
/** @param {{ width: number, height: number }} format */
export const linesOf = ({ width, height }) => Math.min(width, height)

/** The songs that the lists with "Listen offline" need @param {{ isOffline: boolean, songs: { videoId: string }[] }[]} playlists */
export const wantedSongs = (playlists) => new Map(playlists.filter(({ isOffline }) => isOffline).flatMap(({ songs }) => songs.map(song => [song.videoId, song])))

/**
 * The files are those of YouTube, each with its own table of places, so the player finds every second
 * @param {number} duration in seconds
 * @param {(Track & { address: string })[]} tracks
 */
export function savedList(duration, tracks) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" minBufferTime="PT2S" mediaPresentationDuration="PT${duration}S">
<Period id="0" start="PT0S">${tracks.map((track, id) => {
    const [, mimeType, codecs] = /^([\w/]+); codecs="([\w.,-]+)"$/.exec(track.mimeType)
    const isSound = mimeType.startsWith('audio')
    return `
<AdaptationSet id="${id}" contentType="${isSound ? 'audio' : 'video'}" mimeType="${mimeType}" subsegmentAlignment="true" subsegmentStartsWithSAP="1">
<Representation id="${id}" codecs="${codecs}" bandwidth="${Math.round(track.bitrate)}" ${isSound
  ? `audioSamplingRate="${Math.round(track.audioSampleRate ?? 44100)}"`
  : `width="${track.width}" height="${track.height}" frameRate="${Math.round(track.frameRate ?? 30)}"`}>
<BaseURL>${track.address}</BaseURL>
<SegmentBase indexRange="${track.index}"><Initialization range="${track.init}"/></SegmentBase>
</Representation>
</AdaptationSet>`
  }).join('')}
</Period>
</MPD>`
}
