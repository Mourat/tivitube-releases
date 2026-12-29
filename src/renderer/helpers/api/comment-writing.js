/**
 * Writing comments with the sign-in of the TV app, as a phone app does it.
 * The TV app itself only reads comments, so the parameters are built here as YouTube's web page sends them.
 */

const SUCCEEDED = 'STATUS_SUCCEEDED'

/**
 * @param {string} videoId
 * @param {string} text
 */
export function commentRequest(videoId, text) {
  return { commentText: text, createCommentParams: encode(string(2, videoId), bytes(5, []), number(10, 7)) }
}

/**
 * @param {string} videoId
 * @param {string} commentId of a comment, not of a reply
 * @param {string} text
 */
export function replyRequest(videoId, commentId, text) {
  return {
    commentText: text,
    createReplyParams: encode(string(2, videoId), string(4, commentId), bytes(5, number(1, 0)), number(10, 7))
  }
}

/**
 * @param {string} videoId
 * @param {string} commentId
 */
export function deleteRequest(videoId, commentId) {
  return { actions: [encode(number(1, 6), number(2, 2), string(3, commentId), string(5, videoId))] }
}

/**
 * @param {object} data the answer to a new comment or reply
 * @returns {{id: string, author: string, authorId: string, authorThumb: string} | null} null when YouTube took the
 * comment but does not describe it: this must not look like an error, or people send it twice
 */
export function parseCreated(data) {
  const result = findFirst(data, 'actionResult')
  if (result?.status && result.status !== SUCCEEDED) { throw refusal(result) }

  const comment = findFirst(data, 'commentRenderer', ({ commentId }) => commentId)
  if (!comment) {
    if (result?.status === SUCCEEDED) { return null }
    throw new Error('No comment in the answer')
  }

  return {
    id: comment.commentId,
    author: getText(comment.authorText),
    authorId: comment.authorEndpoint?.browseEndpoint?.browseId ?? '',
    authorThumb: comment.authorThumbnail?.thumbnails?.at(-1)?.url ?? ''
  }
}

/** @param {object} data the answer to a deletion */
export function checkDeleted(data) {
  const result = (findFirst(data, 'removeCommentAction') ?? data).actionResult ?? findFirst(data, 'actionResult')
  if (result?.status !== SUCCEEDED) { throw result ? refusal(result) : new Error('No result in the answer') }
}

/** The words of YouTube are for the user, `cause` tells them from other errors */
function refusal(result) {
  return new Error(getText(result.feedbackText) || result.status, { cause: 'youtube' })
}

function getText(text) {
  return text?.simpleText ?? text?.runs?.map(run => run.text).join('') ?? ''
}

function findFirst(node, key, isRight = () => true) {
  if (node === null || typeof node !== 'object') { return undefined }
  if (node[key] && isRight(node[key])) { return node[key] }

  for (const value of Object.values(node)) {
    const found = findFirst(value, key, isRight)
    if (found) { return found }
  }
}

// Protobuf. shortcut: values and lengths up to 127, enough for ids of videos and comments

const number = (field, value) => [field << 3, value]
const bytes = (field, content) => [field << 3 | 2, content.length, ...content]
const string = (field, text) => bytes(field, [...new TextEncoder().encode(text)])

function encode(...fields) {
  return encodeURIComponent(btoa(String.fromCharCode(...fields.flat())))
}
