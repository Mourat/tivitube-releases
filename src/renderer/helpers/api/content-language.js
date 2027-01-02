import i18n from '../../i18n/index'
import store from '../../store/index'
import { getSystemLocale } from '../utils'
import { CONTENT_LANGUAGES, toEnglish } from './to-english'

/** In which YouTube gives the titles. English when the app cannot read the answers in the wanted language */
export async function getContentLanguage() {
  const choice = store.getters.getContentLanguage
  const locale = { system: await getSystemLocale(), app: i18n.global.locale.value }[choice] ?? choice
  const [language] = locale.split(/[-_]/)
  return CONTENT_LANGUAGES.includes(language) ? language : 'en'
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
