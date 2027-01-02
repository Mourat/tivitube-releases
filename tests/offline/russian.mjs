/** An answer as YouTube gives it in Russian: other dates and numbers, and titles that the author has translated */

const AMOUNTS = { K: 'тыс.', M: 'млн', B: 'млрд' }
const THINGS = { views: 'просмотров', subscribers: 'подписчиков', watching: 'зрителей', videos: 'видео' }
const UNITS = { minute: 'мин.', hour: 'ч', day: 'дн.', week: 'нед.', month: 'мес.', year: 'г.' }

/**
 * @param {string} text the answer in English
 * @param {string} body of the request
 * @param {string} [header] Accept-Language
 */
export function inLanguageOfRequest(text, body, header = '') {
  // The made-up account is a Russian one
  const asked = body ? body.match(/"hl":"([\w-]+)"/)?.[1] ?? 'ru' : header
  if (asked !== 'ru') { return text }

  return text
    .replaceAll(/([\d.,]+)([KMB])? (views|subscribers|watching|videos)\b/g, (_, number, amount, thing) => {
      return [amount ? number.replace('.', ',') : number.replaceAll(',', '\u00A0'), AMOUNTS[amount], THINGS[thing]].filter(Boolean).join('\u00A0')
    })
    .replaceAll(/(\d+) (minute|hour|day|week|month|year)s? ago/g, (_, number, unit) => `${number}\u00A0${UNITS[unit]} назад`)
    .replaceAll(/"(\d+)\. /g, '"$1. По-русски: ')
}
