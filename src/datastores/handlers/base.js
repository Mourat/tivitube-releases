import * as db from '../index'

class Settings {
  static find() {
    return db.settings.findAsync({})
  }

  static upsert(_id, value) {
    return db.settings.updateAsync({ _id }, { _id, value }, { upsert: true })
  }
}

class History {
  static find() {
    return db.history.findAsync({}).sort({ timeWatched: -1 })
  }

  static upsert(record) {
    return db.history.updateAsync({ videoId: record.videoId }, record, { upsert: true })
  }

  static updateWatchProgress(videoId, watchProgress) {
    return db.history.updateAsync({ videoId }, { $set: { watchProgress } }, { upsert: true })
  }
}

class SearchHistory {
  static find() {
    return db.searchHistory.findAsync({}).sort({ lastUpdatedAt: -1 })
  }

  static upsert(entry) {
    return db.searchHistory.updateAsync({ _id: entry._id }, entry, { upsert: true })
  }
}

export {
  Settings as settings,
  History as history,
  SearchHistory as searchHistory
}
