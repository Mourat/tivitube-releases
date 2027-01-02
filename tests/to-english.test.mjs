import assert from 'node:assert/strict'
import { test } from 'node:test'

import { languageOf, toEnglish } from '../src/renderer/helpers/api/to-english.js'

const check = (language, pairs) => {
  for (const [text, english] of pairs) { assert.equal(toEnglish({ simpleText: text }, language).simpleText, english, text) }
}

test('Russian words of real answers become English', () => check('ru', [
  ['2 года назад', '2 years ago'], ['5 лет назад', '5 years ago'], ['3 г. назад', '3 years ago'], ['6 л. назад', '6 years ago'],
  ['8 мес. назад', '8 months ago'], ['11 месяцев назад', '11 months ago'], ['2 нед. назад', '2 weeks ago'], ['1 дн. назад', '1 days ago'],
  ['17 ч назад', '17 hours ago'], ['5 мин. назад', '5 minutes ago'], ['Неделю назад', '1 weeks ago'],
  ['2 года назад (изменено)', '2 years ago (edited)'], ['Трансляция закончилась 2 дня назад', 'Streamed 2 days ago'],
  ['17\u00A0252\u00A0484 просмотра', '17,252,484 views'], ['29\u00A0млн просмотров', '29M views'], ['26\u00A0млн', '26M'], ['6,6 миллиона просмотров', '6.6M views'],
  ['3,6\u00A0тыс.', '3.6K'], ['93\u00A0млн подписчиков', '93M subscribers'], ['116 ответов', '116 replies'], ['12 видео', '12 videos'],
  ['493 отметки "Нравится"', '493 likes'], ['1 234 зрителя', '1,234 watching'], [' зрителей', ' watching'],
  ['2\u00A0тыс. просмотров · 6\u00A0ч назад', '2K views · 6 hours ago'],
  ['\u200E\u2068@GLENTYOUTUBE\u2069 • \u206825,1\u00A0млн подписчиков\u2069', '\u200E\u2068@GLENTYOUTUBE\u2069 • 25.1M subscribers'],
  ['Воспроизвести короткое видео "ВЛАД А4, 2,4 миллиона просмотров, 8 месяцев назад"', 'Воспроизвести короткое видео "ВЛАД А4, 2.4M views, 8 months ago'],
  ['Нет просмотров', 'No views'], ['В ЭФИРЕ', 'LIVE'], ['Новое', 'New'], ['Не интересует', 'Not interested']
]))

test('French words become English', () => check('fr', [
  ['il y a 2 ans', '2 years ago'], ['il y a 3 mois', '3 months ago'], ['il y a 5 min', '5 minutes ago'], ['il y a 2 sem.', '2 weeks ago'],
  ['il y a 1 jour (modifié)', '1 days ago (edited)'], ['Diffusé il y a 2 heures', 'Streamed 2 hours ago'],
  ['1,2\u00A0k vues', '1.2K views'], ['17\u00A0M de vues', '17M views'], ['2,5\u00A0Md de vues', '2.5B views'], ['17\u202F252\u202F484 vues', '17,252,484 views'],
  ['93\u00A0M d’abonnés', '93M subscribers'], ['93 millions d\'abonnés', '93M subscribers'], ['12 vidéos', '12 videos'], ['Aucune vue', 'No views']
]))

test('everything else stays as it is', () => {
  check('ru', [['A4', 'A4'], ['16:43', '16:43'], ['116', '116'], ['24 часа челлендж', '24 часа челлендж'], ['5 песен для детей', '5 песен для детей'], ['', '']])
  const titles = { title: { simpleText: '2 года назад' }, overlayMetadata: { primaryText: { content: 'Новое' } }, properties: { commentId: 'a', content: { content: '5 лет назад' } } }
  assert.deepEqual(toEnglish(structuredClone(titles), 'ru'), titles)
  assert.deepEqual(toEnglish({ text: '2 года назад', no: null, n: 1 }, 'de'), { text: '2 года назад', no: null, n: 1 })
})

test('the language that YouTube chose is read from the dates', () => {
  const answer = (...dates) => dates.map(simpleText => ({ title: 'Long ago', date: { simpleText } }))
  assert.equal(languageOf(answer('3\u00A0дня назад', '1 day ago', '2 года назад')), 'ru')
  assert.equal(languageOf(answer('il y a 3\u00A0jours', 'Diffusé il y a 2 ans')), 'fr')
  assert.equal(languageOf(answer('3 days ago')), 'en')
  assert.equal(languageOf(answer('vor 3 Tagen')), 'en')
})
