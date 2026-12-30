/** What the pages of the music have in common on a TV. The queue and the sound are those of the phone, see src/android/music */

import { watch } from 'vue'

import i18n from '../renderer/i18n/index'
import router from '../renderer/router/index'
import { showToast } from '../renderer/helpers/utils'
import { listen, send } from '../android/bridge'
import { offline } from '../android/offline/offline'
import { pageAddress } from '../android/music/addresses'
import { addToQueue, isGoing, music, playMix, togglePlay } from '../android/music/player'
import { changePlaylist, loadPlaylists, newMusicPlaylist } from '../android/music/playlists'

const { t } = i18n.global

export const openPlayer = () => router.push('/music/player')

// The TV goes to sleep or shows another app
listen('shown', (isShown) => { if (!isShown && music.isPlaying) { togglePlay() } })
// The screen saver would take the app away, and the music with it
watch(isGoing, (on) => send('awake', { on }))

/**
 * The menu of a song
 * @param {import('../android/music/parse').Song & { playlistId?: string }} song
 * @param {(path: string | object) => void} go
 * @param {() => void} close
 * @param {() => void} save opens the playlists
 */
export function songOptions(song, go, close, save) {
  const then = (act) => () => {
    close()
    act()
  }
  const page = (browseId) => () => go(pageAddress({ browseId }))
  return [
    { label: t('App.Start mix'), icon: 'tower-broadcast', choose: then(() => { playMix(song); openPlayer() }) },
    { label: t('App.Play next'), icon: 'step-forward', choose: then(() => addToQueue(song, false)) },
    { label: t('App.Add to queue'), icon: 'list', choose: then(() => addToQueue(song, true)) },
    { label: t('App.Add to playlist'), icon: 'yt-bookmark', hasMore: true, choose: save },
    song.playlistId && { label: t('App.Remove from playlist'), icon: 'xmark', choose: then(() => changePlaylist(song.playlistId, song, false)) },
    song.artistId && { label: t('App.Go to artist'), icon: 'yt-person-circle', choose: page(song.artistId) },
    song.albumId && { label: t('App.Go to album'), icon: 'music', choose: page(song.albumId) }
  ].filter(Boolean)
}

/**
 * The user's playlists of music as options of a panel, and a new one with the name of the artist: a remote is no keyboard
 * @param {import('../android/music/parse').Song} song
 * @param {() => void} close
 */
export async function loadSongLists(song, close) {
  let added
  try {
    added = await loadPlaylists(song.videoId)
  } catch (error) {
    console.error(error)
    showToast(t('App.Load error'))
    return null
  }
  const name = song.artist || song.title
  return [
    ...Object.values(offline.playlists).map(({ id, title }) => ({
      label: title,
      isChosen: added.has(id),
      choose: () => {
        close()
        changePlaylist(id, song, !added.has(id))
      }
    })),
    {
      label: t('App.New playlist'),
      note: name,
      icon: 'plus',
      choose: () => {
        close()
        newMusicPlaylist(name, song)
      }
    }
  ]
}
