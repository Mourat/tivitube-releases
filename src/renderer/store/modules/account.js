import { getTvPage, setSubscribed, TV_PAGES } from '../../helpers/api/account'

const state = {
  account: { signedIn: false },
  /** @type {{id: string, name: string, thumbnail: string}[]} */
  accountChannels: [],
  /** @type {{playlistId: string, title: string}[] | null} */
  accountPlaylists: null
}

const getters = {
  getAccount: (state) => state.account,
  getSignedIn: (state) => state.account.signedIn,
  getAccountChannels: (state) => state.accountChannels,
  getAccountPlaylists: (state) => state.accountPlaylists ?? []
}

const actions = {
  async loadAccount({ commit, dispatch }) {
    window.ftElectron.handleAccountChanged((account) => {
      const wasSignedIn = state.account.signedIn
      commit('setAccount', account)
      if (account.signedIn !== wasSignedIn) { dispatch('loadAccountChannels') }
    })

    commit('setAccount', await window.ftElectron.getAccount())
    dispatch('loadAccountChannels')
  },

  async loadAccountChannels({ commit, state }) {
    if (!state.account.signedIn) {
      commit('setAccountChannels', [])
      return
    }

    try {
      commit('setAccountChannels', (await getTvPage(TV_PAGES.SUBSCRIPTIONS)).channels)
    } catch (error) {
      console.error('The subscriptions of the account could not be read', error)
    }
  },

  /** Only the first time, the list seldom changes */
  async loadAccountPlaylists({ commit, state }) {
    if (state.accountPlaylists || !state.account.signedIn) { return }

    commit('setAccountPlaylists', [])
    try {
      const { playlists } = await getTvPage(TV_PAGES.PLAYLISTS)
      commit('setAccountPlaylists', playlists.filter(({ playlistId }) => /^PL/.test(playlistId)))
    } catch (error) {
      console.error(error)
      commit('setAccountPlaylists', null)
    }
  },

  /** @param {{channel: {id: string, name: string, thumbnail: string}, subscribed: boolean}} payload */
  async updateAccountSubscription({ commit, state }, { channel, subscribed }) {
    await setSubscribed(channel.id, subscribed)

    const others = state.accountChannels.filter(({ id }) => id !== channel.id)
    commit('setAccountChannels', subscribed ? [channel, ...others] : others)
  }
}

const mutations = {
  setAccount(state, account) {
    state.account = account
  },

  setAccountPlaylists(state, playlists) {
    state.accountPlaylists = playlists
  },

  setAccountChannels(state, channels) {
    state.accountChannels = channels
  }
}

export default {
  state,
  getters,
  actions,
  mutations
}
