const HDR = ['SMPTEST2084', 'ARIB_STD_B67']

/**
 * An HDR picture on a usual screen is washed out or black, and YouTube always gives the same video without HDR too
 * @template {{ mimeType: string, colorTransferCharacteristics?: string }} T
 * @param {T[]} formats
 * @param {boolean} hasHdrScreen
 * @returns {T[]}
 */
export function chooseHdr(formats, hasHdrScreen) {
  if (hasHdrScreen) { return formats }

  const sdr = formats.filter(format => !HDR.includes(format.colorTransferCharacteristics))
  return sdr.some(format => format.mimeType.startsWith('video/')) ? sdr : formats
}
