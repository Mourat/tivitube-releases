const LATEST_RELEASE = 'https://api.github.com/repos/Mourat/tivitube-releases/releases/latest'

/** @returns {Promise<{version: string, url: string} | null>} the newer release. Android checks the signature of the file */
export async function findRelease() {
  const response = await fetch(LATEST_RELEASE)
  // The page is there before its first release
  if (response.status === 404) { return null }
  if (!response.ok) { throw new Error(`GitHub answered ${response.status}`) }
  return newerRelease(await response.json(), process.env.APP_VERSION)
}

/**
 * @param {{tag_name: string, assets: {name: string, browser_download_url: string}[]}} release
 * @param {string} version of this app
 */
export function newerRelease(release, version) {
  const latest = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1]
  const url = release.assets.find(({ name }) => name.endsWith('.apk'))?.browser_download_url
  if (!latest || !url || latest.localeCompare(version, 'en', { numeric: true }) <= 0) { return null }
  return { version: latest, url }
}

/**
 * @param {string | null} version that was found
 * @param {{version: string, at: number} | null} putOff what the user put off
 * @param {number} now
 */
export const isOffered = (version, putOff, now) => Boolean(version) && (version !== putOff?.version || now - putOff.at >= 86_400_000)
