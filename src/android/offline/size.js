/** @param {number} bytes @param {string} locale */
export function sizeText(bytes, locale) {
  const [unit, size] = bytes >= 1e9 ? ['gigabyte', bytes / 1e9] : ['megabyte', Math.ceil(bytes / 1e6)]
  return new Intl.NumberFormat(locale, { style: 'unit', unit, maximumFractionDigits: 1 }).format(size)
}
