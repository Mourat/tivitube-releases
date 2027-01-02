import assert from 'node:assert/strict'
import { test } from 'node:test'

import { mainColor } from '../src/android/music/cover-color.js'
import { isMusicTitle, withMark, withoutMark } from '../src/android/music/mark.js'
import { parseMusicPage, parseQueue, resizePicture } from '../src/android/music/parse.js'
import { asSound, asVideo, coverOf, nextIndex, shuffleAfter, unshuffle, withoutKnown } from '../src/android/music/queue.js'
import { findClip, findSong, listsWithSong, ownSongs, withClips } from '../src/android/music/search-order.js'
import { musicPage, musicQueue, musicSearch } from './offline/music.mjs'

test('home: shelves of playlists, and the moods', () => {
  const { header, shelves, chips } = parseMusicPage(musicPage({ browseId: 'FEmusic_home' }))
  assert.equal(header, null)
  assert.deepEqual(shelves.map(({ title, isRow }) => [title, isRow]), [['Shelf 1', true], ['Songs for you', true], ['Shelf 2', true]])
  assert.deepEqual([shelves[0].items[0].type, shelves[0].items[0].browseId], ['page', 'VLRDtest1'])
  assert.deepEqual([shelves[1].items[0].videoId, shelves[1].items[0].artist], ['testvid0001', 'Artist 1'])
  assert.equal(chips[0].title, 'Mood 1')
})

test('album: the tracks take the artist and the picture of the album', () => {
  const { header, shelves: [tracks, others] } = parseMusicPage(musicPage({ browseId: 'MPREb_1' }))
  assert.deepEqual([header.title, header.artist, header.artistId, header.isArtist], ['Album 1', 'Artist 1', 'UCartist1', false])
  assert.equal(header.subtitle, 'Album • 1975 • 12 songs • 43 minutes')
  const [track] = tracks.items
  assert.deepEqual([track.number, track.duration, track.artist, track.subtitle], ['1', '3:01', 'Artist 1', '11 M plays'])
  assert.match(track.picture, /^https/)
  assert.equal(track.album, undefined, 'the last column is the time')
  assert.equal(tracks.items.length, 11, 'a track without a video is left out')
  assert.equal(others.title, 'Other versions')
})

test('artist: songs, albums and the way to all songs', () => {
  const { header, shelves: [songs, albums] } = parseMusicPage(musicPage({ browseId: 'UCartist1' }))
  assert.equal(header.isArtist, true)
  assert.equal(header.mix.playlistId, 'RDEMartist')
  assert.deepEqual(songs.more, { browseId: 'VLOLAKall', params: undefined })
  assert.equal(albums.items[0].browseId, 'MPREb_1')
})

test('playlist: the next part of the list', () => {
  const page = parseMusicPage(musicPage({ browseId: 'VLRDtest1' }))
  assert.equal(page.continuation, 'more:VLRDtest1')
  const more = parseMusicPage(musicPage({ continuation: page.continuation }))
  assert.deepEqual([more.shelves.length, more.shelves[0].items.length, more.continuation], [1, 4, null])
})

test('search: the best answer first, everything in one list', () => {
  const { shelves } = parseMusicPage(musicSearch({ query: 'queen' }))
  assert.equal(shelves.length, 1)
  const [best, artist, album, song] = shelves[0].items
  assert.deepEqual([best.title, best.artist, best.duration], ['queen', 'Artist 1', '5:55'])
  assert.deepEqual([artist.isArtist, album.browseId], [true, 'MPREb_1'])
  assert.deepEqual([song.artist, song.albumId], ['Artist 2', 'MPREb_2'])
})

test('order of a search: the artist, then the album and the playlists with the song', async () => {
  const [{ items }] = parseMusicPage(musicSearch({ query: 'Song 1 (Official Video)' })).shelves
  const found = findSong('song 1', items)
  assert.deepEqual([found.song, found.artist], [items[0], items[1]])

  const asked = []
  const lists = await Array.fromAsync(listsWithSong(found, items, async (browseId) => {
    asked.push(browseId)
    return parseMusicPage(musicPage({ browseId }))
  }))
  // The album is known from the search, "Song 41" in the playlist "Live" is another song
  assert.deepEqual(lists.map(({ title }) => title), ['Album 1', 'Greatest hits'])
  assert.deepEqual(asked, ['UCartist1', 'VLPLlive', 'VLPLhits'])
})

test('order of a search: the artist alone, and what has no artist, stay as they are', () => {
  const artist = { type: 'page', isArtist: true, browseId: 'UC1', title: 'Queen' }
  const song = { type: 'song', videoId: '1', title: 'Bohemian Rhapsody', artist: 'Queen', picture: 'https://yt3.googleusercontent.com/1' }
  assert.equal(findSong('queen', [artist, song]), null)
  assert.equal(findSong('queen bohemian rhapsody', [artist, song]).song, song)
  assert.equal(findSong('bohemian', [song]), null)
  // The track with a cover wins over the video
  const video = { ...song, videoId: '2', title: 'Bohemian Rhapsody (Official Video)', picture: 'https://i.ytimg.com/vi/2/hq.jpg' }
  assert.equal(findSong('bohemian', [video, artist, song]).song, song)
  assert.equal(findSong('nothing', []), null)
})

test('search in the own playlists', () => {
  const songs = [{ title: 'Ёлка', artist: 'Queen' }, { title: 'Феникс', artist: 'BEARWOLF' }]
  assert.deepEqual(ownSongs('феникс', songs), [songs[1]])
  assert.deepEqual(ownSongs('queen елк', songs), [songs[0]])
  assert.deepEqual(ownSongs('!', songs), [])
})

test('mix: songs with artist and length', () => {
  const { songs, continuation } = parseQueue(musicQueue({ videoId: 'testvid0003' }))
  assert.deepEqual([songs[0].videoId, songs[0].artist, songs[0].artistId, songs[0].duration], ['testvid0003', 'Artist 3', 'UCartist3', '1:00'])
  assert.deepEqual(songs.map(({ videoId, clipId }) => [videoId, clipId]).slice(0, 2), [['testvid0003', 'testvid0503'], ['testvid0004', undefined]])
  assert.ok(continuation)
  assert.ok(parseQueue(musicQueue({ continuation })).songs.length > 0)
})

test('order of the queue', () => {
  const songs = ['a', 'b', 'c', 'd'].map(videoId => ({ videoId }))
  const shuffled = shuffleAfter(songs, 1, () => 0)
  assert.deepEqual(shuffled.map(song => song.videoId).join(''), 'abdc')
  const added = { videoId: 'e' }
  assert.deepEqual(unshuffle([...shuffled, added], songs), [...songs, added])
  assert.deepEqual([nextIndex(3, 4, 'off'), nextIndex(3, 4, 'all'), nextIndex(1, 4, 'one', true), nextIndex(1, 4, 'one')], [-1, 0, 1, 2])
  assert.deepEqual(withoutKnown(songs, [songs[0], added, added]), [added])
})

test('a song becomes its video, and the same again when the video is refused', () => {
  const song = { videoId: 'sound', clipId: 'video', title: 'A' }
  const video = asVideo(song)
  assert.deepEqual([video.videoId, video.soundId], ['video', 'sound'])
  assert.equal(asVideo(video), video)
  assert.deepEqual([asSound(video).videoId, asVideo(asSound(video)).videoId], ['sound', 'sound'])
  const plain = { videoId: 'sound', clipId: '' }
  assert.equal(asVideo(plain), plain)
  assert.deepEqual(withoutKnown([video], [song]), [], 'a mix does not bring it again')
})

test('colour of a cover: a small strong part wins, a grey cover stays grey', () => {
  const pixels = (...parts) => parts.flatMap(([count, ...color]) => Array.from({ length: count }, () => [...color, 255]).flat())
  assert.deepEqual(mainColor(pixels([95, 130, 135, 140], [5, 176, 32, 36])), { hue: 358, saturation: 56 })
  assert.deepEqual(mainColor(pixels([100, 128, 128, 128])), { hue: 0, saturation: 0 })
  assert.deepEqual(mainColor(pixels([100, 140, 135, 130])), { hue: 0, saturation: 0 })
  assert.equal(mainColor(pixels([60, 20, 40, 200], [40, 20, 60, 30])).hue, 233)
  assert.equal(mainColor([]).saturation, 0)
})

test('size of a cover', () => {
  assert.equal(resizePicture('https://yt3.googleusercontent.com/a=w226-h226-l90-rj', 1080), 'https://yt3.googleusercontent.com/a=w1080-h1080-l90-rj')
  assert.equal(resizePicture('https://i.ytimg.com/vi/a/hq.jpg', 1080), 'https://i.ytimg.com/vi/a/hq.jpg')
})

test('songs with a music video', () => {
  const [{ items }] = withClips(parseMusicPage(musicSearch({ query: 'Phoenix' })).shelves)
  const clipOf = (id) => items.find(({ videoId }) => videoId === id).clipId
  assert.equal(clipOf('testvid0005'), 'testvid0005', 'YouTube says it')
  assert.equal(clipOf('testvid0004'), undefined)
  assert.equal(clipOf('testvid0001'), 'testvid0031', 'the track with its cover gets the video of the same song')
})

test('the official video of a song, not the one of a concert', () => {
  const video = (clipId, title, artist = 'Queen') => ({ type: 'song', videoId: clipId, clipId, title, artist })
  const live = video('live', 'Radio Ga Ga (Live in Budapest)')
  const items = [live, video('other', 'Radio Ga Ga', 'Dream Queen'), video('official', 'Queen - Radio Ga Ga (Official Video)')]
  const song = { type: 'song', videoId: 'sound', title: 'Radio Ga Ga', artist: 'Queen' }
  assert.equal(findClip(song, items), 'official')
  assert.equal(findClip({ ...song, title: 'Radio Ga Ga (Live)' }, items), 'live')
  assert.equal(findClip(song, [live]), 'live')
  assert.equal(findClip({ ...song, title: 'Queen' }, items), undefined)
  assert.equal(findClip({ ...song, artist: 'Queen, David Bowie' }, items), 'official')
})

test('the best answer of a search is an official video too', () => {
  const answer = musicSearch({ query: 'Phoenix' })
  const card = JSON.stringify(answer).replace('"watchEndpoint":{', '"watchEndpoint":{"watchEndpointMusicSupportedConfigs":{"watchEndpointMusicConfig":{"musicVideoType":"MUSIC_VIDEO_TYPE_OMV"}},')
  const [first] = parseMusicPage(JSON.parse(card)).shelves[0].items
  assert.equal(first.clipId, first.videoId)
})

test('the mark is put before the name and taken away', () => {
  assert.equal(withMark(' Дорога '), '♪ Дорога')
  assert.equal(isMusicTitle(withMark('x')), true)
  assert.equal(isMusicTitle('Music ♪'), false)
  assert.equal(withoutMark('♪Дорога'), 'Дорога')
  assert.equal(withoutMark('Видео'), 'Видео')
})

test('the cover of a playlist has as many songs as squares can fill', () => {
  const songs = [...'abcdefghijkl']
  const shown = [1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map(count => coverOf(songs.slice(0, count)).length)
  assert.deepEqual(shown, [1, 1, 1, 4, 4, 6, 6, 6, 9, 9])
  assert.deepEqual(coverOf(['', undefined]), [])
})
