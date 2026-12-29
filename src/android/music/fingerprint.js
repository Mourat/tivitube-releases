/**
 * The fingerprint of a sound as Shazam reads it: the loudest places in its spectrum.
 * After SongRec by marin-m, https://github.com/marin-m/SongRec, GPL-3.0.
 */

export const RATE = 16000
const SIZE = 2048
const BINS = SIZE / 2 + 1
const STEP = 128
const KEPT = 256
/** Upper ends of the four bands in Hz, from 250 Hz on */
const BANDS = [520, 1450, 3500, 5501]

const WINDOW = Float64Array.from({ length: SIZE }, (_, i) => 0.5 * (1 - Math.cos(2 * Math.PI * (i + 1) / (SIZE + 1))))
const COS = Float64Array.from({ length: SIZE / 2 }, (_, i) => Math.cos(2 * Math.PI * i / SIZE))
const SIN = Float64Array.from({ length: SIZE / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / SIZE))

/** Fourier transform in place @param {Float64Array} re @param {Float64Array} im */
function transform(re, im) {
  for (let i = 1, j = 0; i < SIZE; i++) {
    let bit = SIZE >> 1
    for (; j & bit; bit >>= 1) { j ^= bit }
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]] }
  }
  for (let half = 1; half < SIZE; half *= 2) {
    const turn = SIZE / 2 / half
    for (let start = 0; start < SIZE; start += 2 * half) {
      for (let k = 0; k < half; k++) {
        const a = start + k
        const b = a + half
        const x = re[b] * COS[k * turn] - im[b] * SIN[k * turn]
        const y = re[b] * SIN[k * turn] + im[b] * COS[k * turn]
        re[b] = re[a] - x
        im[b] = im[a] - y
        re[a] += x
        im[a] += y
      }
    }
  }
}

const loudness = (value) => Math.max(Math.log(value), 1 / 64) * 1477.3 + 6144

/**
 * @param {Int16Array} samples one channel with 16000 samples in a second
 * @returns {{ pass: number, loudness: number, bin: number }[][]} the peaks of each band
 */
export function findPeaks(samples) {
  const lists = () => Array.from({ length: KEPT }, () => new Float32Array(BINS))
  const spectra = lists()
  const spread = lists()
  const peaks = BANDS.map(() => [])
  const re = new Float64Array(SIZE)
  const im = new Float64Array(SIZE)

  for (let pass = 0; (pass + 1) * STEP <= samples.length; pass++) {
    const end = (pass + 1) * STEP
    for (let i = 0; i < SIZE; i++) { re[i] = (samples[end - SIZE + i] ?? 0) * WINDOW[i] }
    im.fill(0)
    transform(re, im)

    const at = (list, back) => list[(pass + 1 - back + 2 * KEPT) % KEPT]
    const now = at(spectra, 1)
    for (let i = 0; i < BINS; i++) { now[i] = Math.max((re[i] ** 2 + im[i] ** 2) / (1 << 17), 1e-10) }

    const wide = at(spread, 1)
    wide.set(now)
    for (let i = 0; i < BINS - 2; i++) { wide[i] = Math.max(now[i], now[i + 1], now[i + 2]) }
    for (const back of [2, 4, 7]) {
      const former = at(spread, back)
      for (let i = 0; i < BINS; i++) { if (wide[i] > former[i]) { former[i] = wide[i] } }
    }

    if (pass + 1 < 46) { continue }
    const spectrum = at(spectra, 46)
    const near = at(spread, 49)
    for (let i = 10; i <= 1014; i++) {
      const value = spectrum[i]
      if (value < 1 / 64 || value < near[i - 1] ||
        [-10, -7, -4, -3, 1, 2, 5, 8].some(offset => near[i + offset] >= value) ||
        [-53, -45, 165, 172, 179, 186, 193, 200, 214, 221, 228, 235, 242, 249].some(offset => at(spread, -offset)[i - 1] >= value)) {
        continue
      }

      const [before, middle, after] = [loudness(spectrum[i - 1]), loudness(value), loudness(spectrum[i + 1])]
      const bin = i * 64 + Math.trunc((after - before) * 32 / (middle * 2 - before - after) || 0)
      const hertz = Math.trunc(bin * RATE / 2 / 1024 / 64)
      const band = hertz < 250 ? -1 : BANDS.findIndex(top => hertz < top)
      if (band !== -1) { peaks[band].push({ pass: pass + 1 - 46, loudness: Math.trunc(middle), bin }) }
    }
  }
  return peaks
}

/** @param {Uint8Array} bytes */
function crc32(bytes) {
  let crc = -1
  for (const byte of bytes) {
    crc ^= byte
    for (let i = 0; i < 8; i++) { crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0) }
  }
  return ~crc >>> 0
}

/** @param {ReturnType<typeof findPeaks>} peaks @param {number} length of the sound in samples */
export function encodePeaks(peaks, length) {
  /** @type {number[]} */
  const bytes = []
  const u16 = (value) => bytes.push(value & 255, value >> 8 & 255)
  const u32 = (value) => { u16(value & 0xFFFF); u16(value >>> 16) }

  for (const value of [0xCAFE2580, 0, 0, 0x94119C00, 0, 0, 0, 3 << 27, 0, 0, length + RATE * 0.24, (15 << 19) + 0x40000, 0x40000000, 0]) { u32(value) }
  peaks.forEach((list, band) => {
    if (list.length === 0) { return }
    u32(0x60030040 + band)
    const sizeAt = bytes.length
    u32(0)
    let last = 0
    for (const { pass, loudness: loud, bin } of list) {
      if (pass - last >= 255) {
        bytes.push(255)
        u32(pass)
        last = pass
      }
      bytes.push(pass - last)
      u16(loud)
      u16(bin)
      last = pass
    }
    const size = bytes.length - sizeAt - 4
    while (bytes.length % 4 !== 0) { bytes.push(0) }
    bytes.splice(sizeAt, 4, size & 255, size >> 8 & 255, size >> 16 & 255, size >>> 24)
  })

  const result = Uint8Array.from(bytes)
  const view = new DataView(result.buffer)
  view.setUint32(8, result.length - 48, true)
  view.setUint32(52, result.length - 48, true)
  view.setUint32(4, crc32(result.subarray(8)), true)
  return result
}
