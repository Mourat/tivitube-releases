import { createRouter, createWebHashHistory } from 'vue-router'

import { TV_PAGES } from '../renderer/helpers/api/account'

// Loaded late: the pages use helpers that use this router
const ChannelPage = async () => require('./ChannelPage.vue').default
const FeedPage = async () => require('./FeedPage.vue').default
const MusicPage = async () => require('./MusicPage.vue').default
const MusicPlayerPage = async () => require('./MusicPlayerPage.vue').default
const MusicPlaylistPage = async () => require('./MusicPlaylistPage.vue').default
const MusicSearchPage = async () => require('./MusicSearchPage.vue').default
const LibraryPage = async () => require('./LibraryPage.vue').default
const PlaylistPage = async () => require('./PlaylistPage.vue').default
const SearchPage = async () => require('./SearchPage.vue').default
const SettingsPage = async () => require('./SettingsPage.vue').default
const ShortsPage = async () => require('./ShortsPage.vue').default
const SignInPage = async () => require('./SignInPage.vue').default
const YandexPage = async () => require('./YandexPage.vue').default
const SubscriptionsPage = async () => require('./SubscriptionsPage.vue').default
const WatchPage = async () => require('./WatchPage.vue').default

/** The pages of the drawer. Back from them leads to the drawer */
const isRoot = { isRoot: true }
/** Fills the screen, without the drawer */
const isPlayer = { isPlayer: true }

/** Named late for the same reason @param {keyof typeof TV_PAGES} name */
const feed = (name) => ({ component: FeedPage, props: () => ({ id: TV_PAGES[name], hasSearch: name === 'HOME' }) })

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    ...['HOME', 'LIVE', 'GAMING', 'SPORTS', 'NEWS'].map(name => ({ path: `/${name.toLowerCase()}`, ...feed(name), meta: isRoot })),
    { path: '/music', component: MusicPage, meta: isRoot },
    { path: '/music/page/:id', component: MusicPage, props: ({ params, query }) => ({ id: params.id, params: query.params }) },
    { path: '/music/playlist/:id', component: MusicPlaylistPage, props: true },
    { path: '/music/search/:query?', component: MusicSearchPage, props: true },
    { path: '/music/videos', ...feed('MUSIC') },
    { path: '/music/player', component: MusicPlayerPage, meta: isPlayer },
    { path: '/history', ...feed('HISTORY') },
    { path: '/search/:query?', component: SearchPage, props: true, meta: isRoot },
    { path: '/library', component: LibraryPage, meta: isRoot },
    { path: '/subscriptions', component: SubscriptionsPage, meta: isRoot },
    { path: '/settings', component: SettingsPage, meta: isRoot },
    { path: '/sign-in', component: SignInPage },
    { path: '/yandex', component: YandexPage },
    // A link can name a tab of the channel, a TV shows all of them together
    { path: '/channel/:id/:tab?', component: ChannelPage, props: true },
    { path: '/playlist/:id', component: PlaylistPage, props: true },
    { path: '/shorts', component: ShortsPage, meta: isPlayer },
    { path: '/shorts/:id', component: WatchPage, meta: isPlayer },
    { path: '/watch/:id', component: WatchPage, meta: isPlayer },
    { path: '/:rest(.*)', redirect: '/home' }
  ]
})

// A video opened from a video takes its place, so that Back leads to the page where the first one was found
const { push } = router
router.push = (to) => router.currentRoute.value.meta.isPlayer && router.resolve(to).meta.isPlayer ? router.replace(to) : push(to)

export default router
