/*
 * The stream that YouTube really uses (SABR), for checks on a slow network: OFFLINE_SPEED=<file> node tests/offline/android.mjs …
 * The file holds the speed in kbit/s and can change while the video plays. "0": the answers stop.
 * Each quality is as heavy as a real one, though the picture is always the same file.
 */
import { readFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'

import { MediaHeader, VideoPlaybackAbrRequest } from 'googlevideo/protos'
import { CompositeBuffer, UmpWriter } from 'googlevideo/ump'

import { files, QUALITIES, source } from './answers.mjs'

const [MEDIA_HEADER, MEDIA, MEDIA_END, PADDING] = [20, 21, 22, 9999]
const CHUNK = 16_384

/** The places of the pieces in the file, with their times */
function pieces(name) {
  const file = files[name]
  const [start, end] = source(name).index.split('-').map(Number)
  const isLong = file[start + 8] === 1
  const scale = file.readUInt32BE(start + 16)
  let place = end + 1 + (isLong ? Number(file.readBigUInt64BE(start + 28)) : file.readUInt32BE(start + 24))
  let time = 0
  const count = file.readUInt16BE(start + (isLong ? 38 : 30))
  return Array.from({ length: count }, (_, i) => {
    const entry = start + (isLong ? 40 : 32) + i * 12
    const piece = { from: place, to: place += file.readUInt32BE(entry) & 0x7F_FF_FF_FF, start: time, end: time += file.readUInt32BE(entry + 4) / scale }
    return piece
  })
}

let free = 0

/** All answers share one line */
async function send(response, data) {
  for (let i = 0; i < data.length && !response.destroyed; i += CHUNK) {
    let speed
    while ((speed = Number(readFileSync(process.env.OFFLINE_SPEED, 'utf8'))) === 0 && !response.destroyed) { await setTimeout(200) }
    free = Math.max(free, Date.now()) + CHUNK * 8 / speed
    await setTimeout(free - Date.now())
    response.write(data.subarray(i, i + CHUNK))
  }
}

/**
 * @param {URL} url
 * @param {Buffer} body
 * @param {import('node:http').ServerResponse} response
 */
export async function stream(url, body, response) {
  const { clientAbrState, selectedAudioFormatIds, selectedVideoFormatIds, initializationFormatIds } = VideoPlaybackAbrRequest.decode(body)
  const isAudio = clientAbrState.enabledTrackTypesBitfield === 1
  const [formatId] = isAudio ? selectedAudioFormatIds : selectedVideoFormatIds
  const name = isAudio ? 'sound.m4a' : url.searchParams.get('file')
  const isInit = initializationFormatIds.length === 0

  const all = pieces(name)
  const time = Number(clientAbrState.playerTimeMs) / 1000
  const index = isInit ? -1 : all.findIndex(({ end }) => end > time + 0.01)
  const piece = isInit ? { from: 0, to: all[0].from } : all[index]
  const data = files[name].subarray(piece.from, piece.to)
  const weight = isInit ? 0 : (isAudio ? 130_000 : QUALITIES.find(([itag]) => itag === formatId.itag).at(-1)) / 8 * (piece.end - piece.start)

  const buffer = new CompositeBuffer()
  const ump = new UmpWriter(buffer)
  ump.write(MEDIA_HEADER, MediaHeader.encode({ headerId: 1, isInitializationSegment: isInit, segmentNum: index + 1, formatId }).finish())
  ump.write(MEDIA, Buffer.concat([Buffer.of(1), data]))
  ump.write(PADDING, Buffer.alloc(Math.max(0, Math.round(weight - data.length))))
  ump.write(MEDIA_END, Buffer.of(1))

  console.log('SABR', formatId.itag, isInit ? 'init' : index + 1)
  await send(response, Buffer.concat(buffer.chunks))
  response.end()
}
