/** The languages of the voice-over by Yandex, as in packages/shared/src/data/consts.ts of github.com/FOSWLY/vot.js */

/** Yandex understands them in a video */
export const SPOKEN = ['en', 'ru', 'zh', 'ko', 'ar', 'fr', 'it', 'es', 'de', 'ja']
/** Yandex speaks them */
export const VOICES = ['ru', 'en', 'kk']
/** Only this one has live voices */
export const LIVE_VOICE = 'ru'

/**
 * @param {string} chosen empty when the person chose none
 * @param {string} locale of the app
 */
export function getVoiceLanguage(chosen, locale) {
  const own = locale.split('-')[0]
  return [chosen, own].find(language => VOICES.includes(language)) ?? 'en'
}

/** For a video in the language of the voice: nobody needs a translation from Russian into Russian @param {string} spoken */
export function getOtherVoice(spoken) {
  return VOICES.find(language => language !== spoken)
}

/**
 * @param {string} language
 * @param {string} locale of the app
 */
export function getLanguageName(language, locale) {
  const name = new Intl.DisplayNames(locale, { type: 'language' }).of(language)
  return name[0].toLocaleUpperCase(locale) + name.slice(1)
}
