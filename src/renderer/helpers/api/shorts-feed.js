import store from '../../store/index'
import { getAccountShorts } from './account'
import { getNearShort } from './shorts'

/** The user cannot turn to another short while this waits */
const TIMEOUT = 10_000

/** @param {string | null} continuation */
function askAccount(continuation) {
  return Promise.race([
    getAccountShorts(continuation),
    new Promise((_resolve, reject) => setTimeout(() => reject(new Error('No answer')), TIMEOUT))
  ])
}

/** Not from the store: right after a start it does not know the account yet */
export async function getAccountFeed() {
  return (await window.ftElectron.getAccount()).signedIn ? askAccount : null
}

/**
 * @param {string | undefined} current without it: the first short to show
 * @param {1 | -1} step
 */
export async function findShort(current, step) {
  const feed = await getAccountFeed()
  return await getNearShort(current, step, store.getters.getHistoryCacheById, store.getters.getChannelsHiddenIdSet, feed)
}
