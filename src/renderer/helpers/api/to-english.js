/**
 * YouTube translates titles, so it is asked in the language of the user. The app reads the dates, the numbers and the
 * badges by their English words, so those come back to English here, before anything else sees the answer.
 * This file has no imports, so that the tests can use it without a build.
 */

/**
 * Beginnings of words, the first match counts. Russian is taken from real answers (2027-01-02), French from the site.
 * shortcut: any other language is asked for in English as before, add its words here when somebody needs it.
 */
const LANGUAGES = {
  ru: {
    ago: /^(\D+ )?(?:(\d+) )?([а-яё]+)\.? назад( \(\D+\))?$/i,
    units: { с: 'second', мин: 'minute', мес: 'month', м: 'month', ч: 'hour', д: 'day', нед: 'week', г: 'year', л: 'year' },
    amounts: { тыс: 'K', млн: 'M', миллион: 'M', млрд: 'B', миллиард: 'B' },
    things: {
      просмотр: 'views',
      подписчик: 'subscribers',
      видео: 'videos',
      ответ: 'replies',
      отмет: 'likes',
      комментари: 'comments',
      смотр: 'watching',
      зрител: 'watching',
      ожида: 'waiting',
      жд: 'waiting',
      песн: 'songs',
      трек: 'songs',
      выпуск: 'episodes'
    },
    months: { янв: 'Jan', фев: 'Feb', мар: 'Mar', апр: 'Apr', ма: 'May', июн: 'Jun', июл: 'Jul', авг: 'Aug', сен: 'Sep', окт: 'Oct', ноя: 'Nov', дек: 'Dec' },
    premiere: /^(?:премьера|запланирован)/i,
    exact: {
      'нет просмотров': 'No views',
      'зрителей:': 'watching:',
      'только что': '1 second ago',
      новое: 'New',
      'в эфире': 'LIVE',
      'прямой эфир': 'LIVE',
      скоро: 'Upcoming',
      'только для спонсоров': 'Members only',
      'сначала для спонсоров': 'Members first',
      премьера: 'PREMIERE',
      'не интересует': 'Not interested',
      'не рекомендовать видео с этого канала': "Don't recommend channel"
    }
  },
  fr: {
    ago: /^(\D+ )?il y a (\d+) (\p{L}+)\.?( \(\D+\))?$/iu,
    units: { sem: 'week', s: 'second', min: 'minute', m: 'month', h: 'hour', j: 'day', a: 'year' },
    amounts: { milliard: 'B', million: 'M', mille: 'K', md: 'B', k: 'K', m: 'M' },
    things: {
      vue: 'views',
      abonné: 'subscribers',
      vidéo: 'videos',
      réponse: 'replies',
      'j’aime': 'likes',
      "j'aime": 'likes',
      commentaire: 'comments',
      spectateur: 'watching',
      attente: 'waiting',
      titre: 'songs',
      chanson: 'songs',
      épisode: 'episodes'
    },
    months: { janv: 'Jan', févr: 'Feb', mars: 'Mar', avr: 'Apr', mai: 'May', juin: 'Jun', juil: 'Jul', août: 'Aug', sept: 'Sep', oct: 'Oct', nov: 'Nov', déc: 'Dec' },
    premiere: /^(?:première|planifié|programmé|prévu)/i,
    exact: {
      'aucune vue': 'No views',
      "à l'instant": '1 second ago',
      nouveau: 'New',
      nouveauté: 'New',
      'en direct': 'LIVE',
      'à venir': 'Upcoming',
      'réservé aux membres': 'Members only',
      'membres en priorité': 'Members first',
      première: 'PREMIERE',
      'pas intéressé': 'Not interested',
      'pas intéressé(e)': 'Not interested',
      'ça ne m\'intéresse pas': 'Not interested',
      'ne pas recommander la chaîne': "Don't recommend channel",
      'ne pas recommander cette chaîne': "Don't recommend channel"
    }
  }
}

/** What YouTube can be asked in */
export const CONTENT_LANGUAGES = ['en', ...Object.keys(LANGUAGES)]

/** What people wrote. It stays as it is, also when it looks like "2 years ago" */
const WRITTEN_BY_PEOPLE = new Set(['title', 'primaryText', 'description', 'descriptionSnippet', 'contentText', 'attributedDescription', 'detailedMetadataSnippets'])

/**
 * @template T
 * @param {T} data an answer of YouTube, it is changed
 * @param {string} language
 * @returns {T}
 */
export function toEnglish(data, language) {
  const words = LANGUAGES[language]
  if (words) { walk(data, words) }
  return data
}

/** @param {object} data an answer with videos @returns {string} the language of its dates, English when it is unknown */
export function languageOf(data) {
  const text = JSON.stringify(data).replaceAll(/[\u00A0\u202F]/g, ' ')
  const count = pattern => text.match(pattern)?.length ?? 0
  const found = [['en', count(/\d \w+ ago"/g)], ['ru', count(/ назад"/g)], ['fr', count(/"(?:\p{L}+ )?il y a \d/giu)]]
  return found.reduce((best, next) => next[1] > best[1] ? next : best)[0]
}

function walk(object, words) {
  for (const [key, value] of Object.entries(object)) {
    if (WRITTEN_BY_PEOPLE.has(key) || (key === 'content' && 'commentId' in object)) { continue }

    if (typeof value === 'string') {
      object[key] = translate(value, words)
    } else if (value !== null && typeof value === 'object') {
      walk(value, words)
    }
  }
}

function translate(text, words) {
  // The longest are the spoken descriptions of shorts: the title, the views and the date
  if (text.length > 300) { return text }

  const parts = text.split(/( [·•] |, (?=\d))/)
  return parts.length === 1
    ? translatePart(text, words) ?? text
    : parts.map(part => translatePart(part, words) ?? part).join('')
}

function translatePart(original, words) {
  // YouTube puts hard spaces into numbers, and marks of the direction around names
  const text = original.replaceAll(/\s/g, ' ').replaceAll(/[\u200E\u200F\u2066-\u2069"]/g, '').trim()

  const exact = words.exact[text.toLowerCase()]
  if (exact) { return exact }

  const ago = text.match(words.ago)
  const unit = ago && find(words.units, ago[3])
  if (unit) { return `${ago[1] ? 'Streamed ' : ''}${ago[2] ?? 1} ${unit}s ago${ago[4] ? ' (edited)' : ''}` }

  if (words.premiere.test(text)) { return `Premieres ${text}` }

  const date = text.match(/^(?:[^\d]+ )?(\d{1,2})(?:er)? (\p{L}+)\.? (\d{4})(?: г\.?)?$/u)
  const month = date && find(words.months, date[2])
  if (month) { return `${month} ${date[1]}, ${date[3]}` }

  // "1,2 тыс. просмотров", "26 млн", "17 252 484 vues", "12 k de vues". Live, the word comes alone: " зрителей"
  const [, whole, tenths, rest] = text.match(/^(\d[\d ]*)(?:,(\d+))?(.*)$/) ?? [null, '', undefined, /^\s/.test(original) ? text : '']
  const names = rest.trim().split(/ (?:de |d['’])?|^d['’]/).filter(name => name && name !== 'de' && name !== 'en')
  const amount = whole && names[0] && find(words.amounts, names[0])
  if (amount) { names.shift() }
  const thing = names[0] && find(words.things, names[0])
  // Only likes have more words after the thing that is counted
  if (names.length > (thing ? 1 : 0) && thing !== 'likes') { return null }
  if (!thing && !amount) { return null }

  const number = whole.trim().replaceAll(' ', ',') + (tenths ? `.${tenths}` : '') + (amount ?? '')
  return `${number}${thing ? ` ${thing}` : ''}`
}

/**
 * @param {Record<string, string>} beginnings
 * @param {string} word
 */
function find(beginnings, word) {
  const lower = word.toLowerCase()
  const beginning = Object.keys(beginnings).find(key => lower.startsWith(key))
  return beginnings[beginning]
}
