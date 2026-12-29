import { ref } from 'vue'

const STORAGE_KEY = 'channelAvatars'
const LIMIT = 3000
const PARALLEL_REQUESTS = 4

const URL = 'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false&$fields=metadata.channelMetadataRenderer.avatar'
const CONTEXT = { client: { clientName: 'WEB', clientVersion: '2.20260901.00.00', hl: 'en' } }

/** @type {Map<string, import('vue').Ref<string>>} */
const avatars = new Map(readSaved().map(([id, url]) => [id, ref(url)]))
/** @type {string[]} */
const queue = []
let running = 0
let saveTimer = null

/**
 * The lists of videos have no pictures of the channels, youtube.com shows them.
 * They are asked for one by one, the answers are small and kept for the next time.
 * @param {string} channelId
 * @returns {import('vue').Ref<string>} empty until the picture is known
 */
export function getChannelAvatar(channelId) {
  let avatar = avatars.get(channelId)

  if (!avatar) {
    avatar = ref('')
    avatars.set(channelId, avatar)
    queue.push(channelId)
    if (running < PARALLEL_REQUESTS) { work() }
  }

  return avatar
}

async function work() {
  running++

  while (queue.length > 0) {
    // The last ones are those that the user sees now
    const channelId = queue.pop()

    try {
      const response = await fetch(URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: CONTEXT, browseId: channelId })
      })
      const { metadata } = await response.json()
      const url = metadata?.channelMetadataRenderer?.avatar?.thumbnails?.[0]?.url

      if (url) {
        avatars.get(channelId).value = url.replace(/=s\d+/, '=s88')
        saveTimer ??= setTimeout(save, 2000)
      }
    } catch (error) {
      console.error(`No picture of the channel ${channelId}`, error)
    }
  }

  running--
}

function save() {
  saveTimer = null
  const known = [...new Map([...readSaved(), ...[...avatars].map(([id, { value }]) => [id, value])])]
  localStorage.setItem(STORAGE_KEY, JSON.stringify(known.filter(([, url]) => url).slice(-LIMIT)))
}

/** @returns {[string, string][]} */
function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? []
  } catch {
    return []
  }
}
