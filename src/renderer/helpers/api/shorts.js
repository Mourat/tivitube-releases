const API = 'https://www.youtube.com/youtubei/v1/reel/reel_watch_sequence?prettyPrint=false'

/** Ids of the shorts of this tab, in the order the user goes through them */
const queue = []

/** The channel of a short, once it is known: the feed names only that of the first short of an answer */
const channels = new Map()

/** Shorts from a link or a page of a channel. These are shown even when their channel is hidden */
const openedByUser = new Set()

/**
 * @param {string} id
 * @param {string} channelId
 */
export function setShortChannel(id, channelId) { channels.set(id, channelId) }

/** @param {string} id */
export function isOpenedByUser(id) { return openedByUser.has(id) }

/** A new feed always starts with the same popular shorts, so the next start of the app goes on from the last place */
const PLACE = 'shortsContinuation'
let continuation = null

/** The queue holds the shorts of the account, not the general ones */
let isAccountFeed = false
/** YouTube did not give the shorts of the account, until the next start */
let isAccountRefused = false

/** The shorts that YouTube has sent but the user has not seen yet: the next start shows one without a request */
const unseenKey = () => isAccountFeed ? 'shortsUnseenOfAccount' : 'shortsUnseen'

/** The last short that the user has seen: the page without an address goes on after it */
let last

/** @type {Promise<string | undefined> | null} the short that waits for the user, see prepareFirstShort() */
let first = null

/** @returns {Promise<string[]>} */
async function loadGeneralPage() {
  continuation ??= localStorage.getItem(PLACE)
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    // The user cannot turn to another short while this waits
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20260901.00.00' } },
      // "CA8=" asks for a new feed that does not start from a certain short
      ...continuation ? { continuation } : { sequenceParams: 'CA8%3D' }
    })
  })
  if (!response.ok) {
    // The place can be too old. The next request asks for a new feed
    const wasNewFeed = !continuation
    continuation = null
    localStorage.removeItem(PLACE)
    if (wasNewFeed) { throw new Error(`Shorts: ${response.status}`) }
    return []
  }

  const ids = readPage(await response.json())
  if (continuation) { localStorage.setItem(PLACE, continuation) } else { localStorage.removeItem(PLACE) }
  return ids
}

function readPage(data) {
  for (const { command } of data.entries ?? []) {
    const video = command?.reelWatchEndpoint?.unserializedPrefetchData?.playerResponse?.videoDetails
    if (video?.channelId) { setShortChannel(video.videoId, video.channelId) }
  }

  // The answer for an account comes from YouTube's TV app, with its own place for the next page
  continuation = data.continuation ?? data.continuationEndpoint?.continuationCommand?.token ?? null
  return (data.entries ?? [])
    .filter(entry => !entry.command?.reelWatchEndpoint?.adClientParams?.isAd)
    .map(entry => entry.command?.reelWatchEndpoint?.videoId)
    .filter(id => id && !queue.includes(id))
}

/**
 * The shorts that YouTube picks for the account. This feed is new at each start, so its place is not kept
 * @param {(continuation: string | null) => Promise<object>} askAccount
 */
async function loadAccountPage(askAccount) {
  const wasNewFeed = !continuation
  try {
    return readPage(await askAccount(continuation))
  } catch (error) {
    continuation = null
    if (!wasNewFeed) { return [] }

    console.error('No Shorts of the account, the general ones instead', error)
    const ids = await loadGeneralPage()
    isAccountRefused = true
    return ids
  }
}

/** The shorts that wait belong to the feed before the sign-in or sign-out */
function changeFeed(current) {
  isAccountFeed = !isAccountFeed
  isAccountRefused = false
  continuation = null
  first = null
  queue.length = queue.indexOf(current) + 1
}

/**
 * @param {string} [current] without it: the first short to show
 * @param {1 | -1} step
 * @param {Record<string, object>} watched the history by id: these are left out while there are others
 * @param {Set<string>} [hidden] ids of the channels that are left out
 * @param {((continuation: string | null) => Promise<object>) | null} [askAccount] with it: the feed of the account
 * @returns {Promise<string | undefined>}
 */
export async function getNearShort(current, step, watched, hidden, askAccount) {
  if (Boolean(askAccount) !== isAccountFeed) { changeFeed(current) }

  if (!current && first) {
    const ready = first
    first = null
    try { return await ready } catch { /* the usual way then */ }
  }

  // A short from another page comes before the one that is ready
  if (current && !queue.includes(current)) {
    openedByUser.add(current)
    first ? queue.unshift(current) : queue.push(current)
  }
  if (current) {
    first = null
    last = current
  }

  if (!current && queue.length === 0) {
    queue.push(...JSON.parse(localStorage.getItem(unseenKey()) ?? '[]').filter(id => !watched[id]))
    if (queue.length > 0) { return queue[0] }
  }

  let index = queue.indexOf(current ?? last) + step
  const seen = []
  const passHidden = () => { while (hidden?.has(channels.get(queue[index]))) { index += step } }
  passHidden()
  // The first answers hold a single short, and all of an answer can be watched, so one request can be too little
  for (let i = 0; index >= queue.length && i < 5; i++) {
    const ids = askAccount && !isAccountRefused ? await loadAccountPage(askAccount) : await loadGeneralPage()
    for (const id of ids) { (watched[id] ? seen : queue).push(id) }
    passHidden()
  }
  // A watched one is better than nothing
  if (index >= queue.length) {
    queue.push(...seen)
    passHidden()
  }

  if (step === 1) { localStorage.setItem(unseenKey(), JSON.stringify(queue.slice(index))) }
  return queue[index]
}

/**
 * Gets the first short ready while the user looks at another page
 * @param {Record<string, object>} watched
 * @param {(id: string) => Promise<object>} load
 * @param {Set<string>} [hidden]
 * @param {(continuation: string | null) => Promise<object>} [askAccount]
 */
export function prepareFirstShort(watched, load, hidden, askAccount) {
  if (first || queue.length > 0) { return }
  first = getNearShort(undefined, 1, watched, hidden, askAccount)
  first.then(id => { if (id) { preloadShort(id, load) } }, () => { first = null })
}

/** @param {string} videoId */
export function getShortPicture(videoId) {
  return `https://i.ytimg.com/vi/${videoId}/oardefault.jpg`
}

/**
 * For the `load` event of a picture. Not every short has an upright one, and not every video a big one:
 * YouTube answers with a grey one, 120 pixels wide, that loads without an error
 * @param {Event} event
 */
export function replaceGreyPicture({ target }) {
  const url = target.src.replace(/oardefault|hq720/, 'hqdefault')
  if (target.naturalWidth <= 120 && target.src !== url) { target.src = url }
}

/** After this time the addresses of a video can be too old */
const PRELOAD_LIFETIME = 60 * 60 * 1000

/** @type {Map<string, { time: number, info: Promise<object> }>} */
const preloaded = new Map()

/**
 * Asks for the next short while the current one plays. Only one: many requests make YouTube block the address
 * @param {string} id
 * @param {(id: string) => Promise<object>} load
 */
export async function preloadShort(id, load) {
  if (preloaded.has(id)) { return }

  // More than one is kept, so that a step back does not ask for the same one again
  if (preloaded.size >= 4) { preloaded.delete(preloaded.keys().next().value) }
  const info = load(id).then((video) => {
    const channelId = video?.info?.basic_info?.channel_id
    if (channelId) { setShortChannel(id, channelId) }
    return video
  })
  const short = { time: Date.now(), info }
  preloaded.set(id, short)

  let failed
  try {
    // A refusal is an answer, not an error. Kept, it would still be shown when the block is gone
    failed = (await short.info).info?.playability_status?.status === 'LOGIN_REQUIRED'
  } catch {
    failed = true
  }
  if (failed && preloaded.get(id) === short) { preloaded.delete(id) }
}

/**
 * Connects to the server of a short that is asked for already, while the page still moves. Sends no request
 * @param {string} id
 */
export async function connectToShort(id) {
  const { info } = await getPreloadedShort(id) ?? {}
  const address = info?.streaming_data?.server_abr_streaming_url
  if (!address) { return }

  const link = document.createElement('link')
  link.rel = 'preconnect'
  link.crossOrigin = 'anonymous'
  link.href = new URL(address).origin
  document.head.append(link)
  setTimeout(() => link.remove(), 10_000)
}

/**
 * @param {string} id
 * @returns {Promise<object> | undefined}
 */
export function getPreloadedShort(id) {
  const short = preloaded.get(id)
  if (short && Date.now() - short.time < PRELOAD_LIFETIME) { return short.info }
  preloaded.delete(id)
}

/**
 * @param {string} id
 * @returns {Promise<object> | undefined}
 */
export function takePreloadedShort(id) {
  const info = getPreloadedShort(id)
  preloaded.delete(id)
  return info
}
