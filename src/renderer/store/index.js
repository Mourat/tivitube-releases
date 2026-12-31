import { createStore } from 'vuex'

import account from './modules/account'
import history from './modules/history'
import searchHistory from './modules/search-history'
import settings from './modules/settings'

export default createStore({ modules: { account, history, searchHistory, settings } })
