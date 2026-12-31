/** In seconds. YouTube writes "90", "90s" or "1h2m3s" */
function readTime(text) {
  const { hours = 0, minutes = 0, seconds = 0 } = text.match(/^(?:(?<hours>\d+)h)?(?:(?<minutes>\d+)m)?(?:(?<seconds>\d+)s?)?$/)?.groups ?? {}
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds)
}

/**
 * The page of the app for a link of YouTube
 * @param {string} link
 * @returns {string | { path: string, query: object } | null} null: the TV has no such page
 */
export function pageOfLink(link) {
  if (!URL.canParse(link)) { return null }
  const { host, pathname, searchParams } = new URL(link)
  const list = searchParams.get('list')

  const video = host === 'youtu.be'
    ? pathname.match(/^\/([\w-]{11})/)?.[1]
    : pathname === '/watch' ? searchParams.get('v')?.slice(0, 11) : pathname.match(/^\/(?:embed|shorts|live)\/(?!videoseries$)([\w-]+)$/)?.[1]
  if (video) {
    const timestamp = readTime(searchParams.get('t') ?? '')
    return { path: `/watch/${video}`, query: { ...timestamp && { timestamp }, ...list && { playlistId: list } } }
  }

  const show = pathname.match(/^\/show\/VL(.+)/)?.[1]
  if (show) { return `/playlist/${show}` }
  if (/^\/(?:playlist\/?|embed(?:\/?videoseries)?)$/.test(pathname)) { return list && `/playlist/${list}` }

  if (/^\/(?:results|search)\/?$/.test(pathname)) {
    const query = searchParams.get('q') ?? searchParams.get('search_query')
    return query && `/search/${encodeURIComponent(query)}`
  }

  if (/^\/(?:hashtag|post|feed|clip)\//.test(pathname)) { return null }
  const channel = pathname.match(/^\/(?:(?:channel|user|c)\/)?([^/]+)(?:\/(?:join|featured|videos|shorts|live|streams|podcasts|releases|courses|shows|playlists|about|community|channels))?\/?$/)?.[1]
  return channel ? `/channel/${channel}` : null
}
