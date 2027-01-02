/** YouTube sends a whole file slowly, and its parts at full speed */
const PART = 5_000_000

/**
 * YouTube gets the same question as from the player (`requestFilter` in utils.js): the part stands in the address, not in a header
 * @param {import('googlevideo/shared-types').SabrFormat & { url: string }} format
 * @param {AbortSignal} signal
 * @returns {ReadableStream<Uint8Array>}
 */
export function openFile({ url, contentLength }, signal) {
  const isYouTube = new URL(url).hostname.endsWith('.googlevideo.com')
  const size = contentLength || Infinity
  let at = 0
  return new ReadableStream({
    async pull(controller) {
      const part = `${at}-${Math.min(at + PART, size) - 1}`
      const response = isYouTube
        ? await fetch(`${url}&range=${part}`, { method: 'POST', body: new Uint8Array([0x78, 0]), signal })
        : await fetch(url, { headers: { Range: `bytes=${part}` }, signal })
      if (!response.ok) { throw new Error(`Answer ${response.status}`) }
      const data = new Uint8Array(await response.arrayBuffer())
      // Without the header the whole file comes at once
      const isLast = (!isYouTube && response.status === 200) || at + data.length >= size || data.length < PART
      at += data.length
      if (data.length > 0) { controller.enqueue(data) }
      if (isLast) { controller.close() }
    }
  }, { highWaterMark: 1 })
}
