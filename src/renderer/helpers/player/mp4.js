/**
 * Joins the video and the audio of YouTube, two fragmented MP4 files, into one while they are downloaded:
 * the header gets both tracks, then the fragments follow each other in the order of time.
 */

/** @param {Uint8Array[]} parts */
function concat(parts) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0))
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

/** @param {Uint8Array} data */
const view = (data) => new DataView(data.buffer, data.byteOffset, data.byteLength)

/** @param {Uint8Array} box */
const typeOf = (box) => String.fromCharCode(...box.subarray(4, 8))

/** @param {Uint8Array} data */
function sizeOf(data) {
  const size = view(data).getUint32(0)
  return size === 1 ? Number(view(data).getBigUint64(8)) : size
}

/**
 * @param {Uint8Array} box a box that contains only boxes
 * @returns {Uint8Array[]}
 */
function childrenOf(box) {
  const children = []
  for (let offset = 8; offset < box.length;) {
    const child = box.subarray(offset)
    children.push(child.subarray(0, sizeOf(child)))
    offset += sizeOf(child)
  }
  return children
}

/**
 * @param {Uint8Array} box
 * @param {...string} path
 * @returns {Uint8Array}
 */
function find(box, ...path) {
  const result = path.reduce((parent, type) => childrenOf(parent).find(child => typeOf(child) === type), box)
  if (!result) { throw new Error(`No ${path.join('/')} in the MP4 file`) }
  return result
}

/**
 * @param {string} type
 * @param {Uint8Array[]} children
 */
function makeBox(type, children) {
  const header = new Uint8Array(8)
  view(header).setUint32(0, children.reduce((size, child) => size + child.length, 8))
  header.set([...type].map(char => char.charCodeAt(0)), 4)
  return concat([header, ...children])
}

/** @param {Uint8Array} trak */
function trackIdPosition(trak) {
  const header = find(trak, 'tkhd')
  return [view(header), header[8] === 1 ? 28 : 20]
}

/**
 * @param {Uint8Array} box
 * @param {number} time position of a time in a box of version 0, in version 1 it has 8 bytes
 */
function readTime(box, time) {
  return box[8] === 1 ? Number(view(box).getBigUint64(time)) : view(box).getUint32(time)
}

/**
 * Splits a stream into its boxes
 * @param {ReadableStream<Uint8Array>} stream
 */
async function * readBoxes(stream) {
  /** @type {Uint8Array[]} */
  let chunks = []
  let length = 0

  for await (const chunk of stream) {
    chunks.push(chunk)
    length += chunk.length

    while (length >= 8) {
      if (chunks[0].length < 16) { chunks = [concat(chunks)] }

      // A large box has its size after the type
      if (length < 16 && view(chunks[0]).getUint32(0) === 1) { break }

      const size = sizeOf(chunks[0])
      if (size < 8) { throw new Error('Broken MP4 file') }
      if (length < size) { break }

      const data = chunks.length > 1 ? concat(chunks) : chunks[0]
      yield data.subarray(0, size)
      chunks = [data.subarray(size)]
      length -= size
    }
  }

  if (length > 0) { throw new Error('The stream ended in the middle') }
}

/**
 * @param {ReadableStream<Uint8Array>} stream
 * @param {number} trackId
 */
async function openTrack(stream, trackId) {
  const boxes = readBoxes(stream)
  let ftyp

  for await (const box of { [Symbol.asyncIterator]: () => ({ next: () => boxes.next() }) }) {
    if (typeOf(box) === 'ftyp') { ftyp = box }
    if (typeOf(box) !== 'moov') { continue }

    // The boxes point into the header, so this changes it
    const trak = find(box, 'trak')
    const [header, position] = trackIdPosition(trak)
    header.setUint32(position, trackId)
    const trex = find(box, 'mvex', 'trex')
    view(trex).setUint32(12, trackId)

    const mdhd = find(trak, 'mdia', 'mdhd')
    const timescale = view(mdhd).getUint32(mdhd[8] === 1 ? 28 : 20)

    return { ftyp, moov: box, trak, trex, fragments: readFragments(boxes, trackId, timescale) }
  }

  throw new Error('No header in the MP4 file')
}

/**
 * @param {AsyncGenerator<Uint8Array>} boxes
 * @param {number} trackId
 * @param {number} timescale
 */
async function * readFragments(boxes, trackId, timescale) {
  let moof

  for await (const box of boxes) {
    if (typeOf(box) === 'moof') {
      moof = box
    } else if (typeOf(box) === 'mdat' && moof) {
      const traf = find(moof, 'traf')
      const tfhd = view(find(traf, 'tfhd'))
      // Positions from the start of the file would be wrong in the new file
      if (tfhd.getUint32(8) & 1) { throw new Error('Unsupported MP4 file') }
      tfhd.setUint32(12, trackId)

      yield { time: readTime(find(traf, 'tfdt'), 12) / timescale, moof, mdat: box }
      moof = undefined
    }
  }
}

/**
 * @param {ReadableStream<Uint8Array>} videoStream
 * @param {ReadableStream<Uint8Array>} audioStream
 * @yields {Uint8Array} the next piece of the new file
 */
export async function * joinTracks(videoStream, audioStream) {
  const [video, audio] = await Promise.all([openTrack(videoStream, 1), openTrack(audioStream, 2)])

  yield video.ftyp
  yield makeBox('moov', childrenOf(video.moov).flatMap(box => {
    switch (typeOf(box)) {
      case 'mvhd':
        // The number of the next track is the last field
        view(box).setUint32(box.length - 4, 3)
        return [box]
      case 'trak':
        return [box, audio.trak]
      case 'mvex':
        return [makeBox('mvex', [...childrenOf(box), audio.trex])]
      default:
        return [box]
    }
  }))

  const tracks = [video.fragments, audio.fragments]
  const next = await Promise.all(tracks.map(track => track.next()))

  for (let number = 1; next.some(({ done }) => !done); number++) {
    const index = next[1].done || (!next[0].done && next[0].value.time <= next[1].value.time) ? 0 : 1
    const { moof, mdat } = next[index].value

    view(find(moof, 'mfhd')).setUint32(12, number)
    yield moof
    yield mdat

    next[index] = await tracks[index].next()
  }
}
