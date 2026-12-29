import { reactive } from 'vue'

import i18n from '../renderer/i18n/index'
import { getPlaylistsForVideo, setInPlaylist } from '../renderer/helpers/api/account'
import { showToast } from '../renderer/helpers/utils'

/**
 * The playlists of the account as options of a panel, with a mark on those that have the video
 * @param {string} videoId
 */
export async function loadLists(videoId) {
  const { t } = i18n.global
  let playlists
  try {
    playlists = await getPlaylistsForVideo(videoId)
  } catch (error) {
    console.error(error)
    showToast(t('App.Load error'))
    return null
  }

  return playlists.map(({ playlistId, title, added }) => {
    const option = reactive({
      label: title,
      isChosen: added,
      choose: async () => {
        try {
          await setInPlaylist(playlistId, videoId, !option.isChosen)
          option.isChosen = !option.isChosen
          showToast(option.isChosen ? t('App.Added') : t('App.Removed'))
        } catch (error) {
          console.error(error)
          showToast(t('App.Account error'))
        }
      }
    })
    return option
  })
}
