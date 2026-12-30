/**
 * How many subscribers the author of a video has. A video of several channels has them only in the list of its channels, the main one first
 * @param {import('youtubei.js').YTNodes.VideoOwner | undefined} owner
 * @returns {string} as YouTube writes it, empty when it is hidden
 */
export function subscribersOf(owner) {
  const [main] = owner?.endpoint?.command?.inline_content?.custom_content?.items ?? []
  // "@name • 5.26K subscribers"
  return owner?.subscriber_count?.text || main?.subtitle?.text?.split('•')[1] || ''
}
