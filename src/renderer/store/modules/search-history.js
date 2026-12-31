import { DBSearchHistoryHandlers } from '../../../datastores/handlers/index'

/** So many earlier searches stand among the suggestions */
const SHOWN = 4

const state = {
  searchHistoryEntries: []
}

const getters = {
  getLatestMatchingSearchHistoryNames: (state) => (id) => {
    const matches = []
    let counter = 0

    for (const entry of state.searchHistoryEntries) {
      // The search by voice starts with a capital letter
      if (entry._id.toLowerCase().startsWith(id.toLowerCase())) {
        matches.push(entry._id)

        counter++

        if (counter === SHOWN) {
          break
        }
      }
    }

    // prioritize more concise matches
    return matches.sort((a, b) => a.length - b.length)
  }
}

const actions = {
  async grabSearchHistoryEntries({ commit }) {
    try {
      const results = await DBSearchHistoryHandlers.find()
      commit('setSearchHistoryEntries', results)
    } catch (errMessage) {
      console.error(errMessage)
    }
  },

  async updateSearchHistoryEntry({ commit }, searchHistoryEntry) {
    try {
      await DBSearchHistoryHandlers.upsert(searchHistoryEntry)
      commit('upsertSearchHistoryEntryToList', searchHistoryEntry)
    } catch (errMessage) {
      console.error(errMessage)
    }
  }
}

const mutations = {
  setSearchHistoryEntries(state, searchHistoryEntries) {
    state.searchHistoryEntries = searchHistoryEntries
  },

  upsertSearchHistoryEntryToList(state, updatedSearchHistoryEntry) {
    state.searchHistoryEntries = state.searchHistoryEntries.filter((p) => {
      return p._id !== updatedSearchHistoryEntry._id
    })

    state.searchHistoryEntries.unshift(updatedSearchHistoryEntry)
  }
}

export default { state, getters, actions, mutations }
