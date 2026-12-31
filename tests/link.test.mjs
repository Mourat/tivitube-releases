import assert from 'node:assert/strict'
import { test } from 'node:test'

import { pageOfLink } from '../src/tv/link.js'

test('a link of YouTube opens the page of the TV', () => {
  const pages = {
    'https://youtu.be/abcdefghijk?t=90': { path: '/watch/abcdefghijk', query: { timestamp: 90 } },
    'https://www.youtube.com/watch?v=abcdefghijk&list=PL1&t=1h2m3s': { path: '/watch/abcdefghijk', query: { timestamp: 3723, playlistId: 'PL1' } },
    'https://m.youtube.com/shorts/abcdefghijk': { path: '/watch/abcdefghijk', query: {} },
    'https://www.youtube.com/playlist?list=PL1': '/playlist/PL1',
    'https://www.youtube.com/embed/videoseries?list=PL1': '/playlist/PL1',
    'https://www.youtube.com/results?search_query=a+b': '/search/a%20b',
    'https://www.youtube.com/channel/UC1/videos': '/channel/UC1',
    'https://www.youtube.com/@name': '/channel/@name',
    'https://www.youtube.com/feed/subscriptions': null,
    'https://www.youtube.com/': null,
    'no link': null
  }
  for (const [link, page] of Object.entries(pages)) { assert.deepEqual(pageOfLink(link), page, link) }
})
