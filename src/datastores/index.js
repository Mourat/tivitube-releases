import Datastore from '@seald-io/nedb'

/**
 * @param {string} name
 */
function createDatastore(name) {
  return new Datastore({
    filename: `${name}.db`,
    autoload: true,
    // Automatically clean up corrupted data, instead of crashing
    corruptAlertThreshold: 1
  })
}

export const settings = createDatastore('settings')
export const history = createDatastore('history')
export const searchHistory = createDatastore('search-history')
