import i18n from '../../i18n/index'
import store from '../../store/index'
import { getSystemLocale } from '../utils'
import { CONTENT_LANGUAGES, languageOf, toEnglish } from './to-english'

const DAY = 24 * 60 * 60 * 1000
/** @type {Promise<string> | null} */
let asking = null

/** In which YouTube gives the titles. English when the app cannot read the answers in the wanted language */
export async function getContentLanguage() {
  const source = store.getters.getContentLanguage
  if (source === 'account' && store.getters.getSignedIn) {
    asking ??= getAccountLanguage().finally(() => { asking = null })
    const language = await asking
    if (language) { return language }
  }

  const locale = source === 'app' ? i18n.global.locale.value : await getSystemLocale()
  const [language] = locale.split(/[-_]/)
  return CONTENT_LANGUAGES.includes(language) ? language : 'en'
}

/** YouTube does not name the language of an account. Asked in no language it chooses one itself, once a day is enough */
async function getAccountLanguage() {
  const { handle, name } = store.getters.getAccount
  const owner = handle || name
  const kept = JSON.parse(localStorage.getItem('accountLanguage'))
  if (kept?.owner === owner && Date.now() - kept.time < DAY) { return kept.language }

  try {
    const language = languageOf(await window.ftElectron.accountRequest('browse', { browseId: 'default' }, null))
    localStorage.setItem('accountLanguage', JSON.stringify({ owner, language, time: Date.now() }))
    return language
  } catch (error) {
    console.error('The language of the account could not be read', error)
    return null
  }
}

/**
 * @param {string} endpoint
 * @param {object} body
 */
export async function accountRequest(endpoint, body) {
  const language = await getContentLanguage()
  return toEnglish(await window.ftElectron.accountRequest(endpoint, body, language), language)
}

/**
 * For the sessions of YouTube.js
 * @param {string} language
 * @param {(input, init) => Promise<Response>} fetchFunc
 * @returns {(input, init) => Promise<Response>}
 */
export function readInEnglish(language, fetchFunc) {
  if (language === 'en') { return fetchFunc }

  return async (input, init) => {
    // The pages of the music are shown as they come
    if (!input.url?.startsWith('https://www.youtube.com/youtubei/v1/') || typeof init?.body !== 'string' || init.body.includes('"WEB_REMIX"')) {
      return fetchFunc(input, init)
    }

    // The app knows the reasons of a refusal and the names of the sound tracks in English
    if (input.url.startsWith('https://www.youtube.com/youtubei/v1/player')) {
      return fetchFunc(input, { ...init, body: init.body.replace(`"hl":"${language}"`, '"hl":"en"') })
    }

    const response = await fetchFunc(input, init)
    return response.ok
      ? Response.json(toEnglish(await response.json(), language), { status: response.status })
      : response
  }
}
