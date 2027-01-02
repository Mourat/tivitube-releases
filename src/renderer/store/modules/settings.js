import i18n, { loadLocale } from '../../i18n/index'
import allLocales from '../../../../static/locales/activeLocales.json'
import { DBSettingHandlers } from '../../../datastores/handlers/index'

/** Each one has a getter and an action that saves it: `getExample` and `updateExample` */
const state = {
  // Off: a clip is 3-4 MB and several requests for each song
  clipAutoplay: false,
  // Where it comes from: 'system' or 'account'
  contentLanguage: 'system',
  defaultQuality: '1080',
  playNextVideo: false,
  playWithAccount: true,
  useSponsorBlock: true,
  // Of the translation. Empty: the language of the app
  voiceOverLanguage: '',
  // The video's own sound under the voice, percent
  voiceOverOriginalVolume: 15,
  voiceOverVolume: 100
}

/** The texts in the language of the TV */
async function loadTexts() {
  const system = await window.ftElectron.getSystemLocale()
  const language = system.split('-')[0]
  const known = allLocales.filter(locale => locale.split('-')[0] === language)
  const locale = known.find(name => name === system) ?? known.find(name => !name.includes('-')) ?? known.sort()[0] ?? 'en-US'

  // "es" and "pt" stand in for texts that their other forms do not have
  const names = new Set(['es', 'pt'].includes(language) ? [language, locale] : [locale])
  await Promise.allSettled([...names].map(name => loadLocale(name)))
  i18n.global.locale.value = locale
}

const getters = {}
const mutations = {
  setSetting(state, { name, value }) { state[name] = value }
}
const actions = {
  async grabUserSettings({ commit }) {
    loadTexts()
    try {
      for (const { _id: name, value } of await DBSettingHandlers.find()) {
        // An older version can have saved one that does not exist any more
        if (name in state) { commit('setSetting', { name, value }) }
      }
    } catch (error) {
      console.error(error)
    }
  }
}

for (const name of Object.keys(state)) {
  const ending = name[0].toUpperCase() + name.slice(1)
  getters[`get${ending}`] = (state) => state[name]
  actions[`update${ending}`] = async ({ commit }, value) => {
    try {
      await DBSettingHandlers.upsert(name, value)
      commit('setSetting', { name, value })
    } catch (error) {
      console.error(error)
    }
  }
}

export default { state, getters, actions, mutations }
