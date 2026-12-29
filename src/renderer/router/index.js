import { h } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { getTvPage, PRIVATE_PLAYLISTS, TV_PAGES } from '../helpers/api/account'
import i18n from '../i18n/index'
import store from '../store/index'
import TvFeed from '../components/TvFeed/TvFeed.vue'
import Home from '../views/Home/Home.vue'
import Library from '../views/Library/Library.vue'
import SignIn from '../views/SignIn/SignIn.vue'
import Subscriptions from '../views/Subscriptions/Subscriptions.vue'
import SubscribedChannels from '../views/SubscribedChannels/SubscribedChannels.vue'
import ProfileSettings from '../views/ProfileSettings/ProfileSettings.vue'
import Trending from '../views/Trending/Trending.vue'
import Popular from '../views/Popular/Popular.vue'
import UserPlaylists from '../views/UserPlaylists/UserPlaylists.vue'
import History from '../views/History/History.vue'
import Settings from '../views/Settings/Settings.vue'
import About from '../views/About/About.vue'
import SearchPage from '../views/SearchPage/SearchPage.vue'
import Playlist from '../views/Playlist/Playlist.vue'
import Channel from '../views/Channel/Channel.vue'
import Shorts from '../views/Shorts/Shorts.vue'
import Watch from '../views/Watch/Watch.vue'
import Hashtag from '../views/Hashtag/Hashtag.vue'
import Post from '../views/Post.vue'

/**
 * A page of the account
 * @param {string} browseId
 * @param {string} title a key of the texts
 */
function accountPage(browseId, title) {
  return h(TvFeed, {
    key: browseId,
    // eslint-disable-next-line @intlify/vue-i18n/no-dynamic-keys
    title: i18n.global.t(`App.${title}`),
    load: continuation => getTvPage(browseId, continuation)
  })
}

/* These pages show the account, or what is saved on this computer without one */
const SubscriptionsPage = () => store.getters.getSignedIn
  ? process.env.IS_ANDROID
    ? h('div', [h(require('../../android/ChannelRow.vue').default), accountPage(TV_PAGES.SUBSCRIPTIONS, 'Subscriptions')])
    : accountPage(TV_PAGES.SUBSCRIPTIONS, 'Subscriptions')
  : h(Subscriptions)

const HistoryPage = () => store.getters.getSignedIn ? accountPage(TV_PAGES.HISTORY, 'History') : h(History)

const PlaylistsPage = () => store.getters.getSignedIn
  ? h('div', [accountPage(TV_PAGES.PLAYLISTS, 'Playlists'), h(UserPlaylists)])
  : h(UserPlaylists)

// Without a name the router takes a function for the loader of a component
SubscriptionsPage.displayName = 'SubscriptionsPage'
HistoryPage.displayName = 'HistoryPage'
PlaylistsPage.displayName = 'PlaylistsPage'

const PrivatePlaylistPage = ({ id }) => accountPage(`VL${id}`, PRIVATE_PLAYLISTS[id])
PrivatePlaylistPage.displayName = 'PrivatePlaylistPage'
PrivatePlaylistPage.props = ['id']

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      redirect: '/home'
    },
    {
      name: 'home',
      path: '/home/:topic?',
      meta: {
        title: 'Home'
      },
      component: Home
    },
    ...process.env.IS_ANDROID
      ? ['/music', '/music/page/:id', '/music/search/:query'].map(path => ({
          path,
          meta: {
            title: 'Music'
          },
          // Later: the music itself needs the router
          component: async () => require('../../android/music/MusicPage.vue').default,
          props: ({ params: { id, query }, query: { params, kind } }) => ({ id, query, params, kind })
        }))
      : [],
    ...process.env.IS_ANDROID
      ? [
          { path: '/downloads', meta: { title: 'Library' }, component: async () => require('../../android/offline/DownloadsPage.vue').default },
          { path: '/music/playlist/:id', meta: { title: 'Music' }, props: true, component: async () => require('../../android/music/PlaylistPage.vue').default }
        ]
      : [],
    {
      path: '/library',
      meta: {
        title: 'Library'
      },
      component: Library
    },
    {
      path: '/sign-in',
      meta: {
        title: 'Sign in'
      },
      component: SignIn
    },
    {
      path: '/feed/:id(WL|LL)',
      meta: {
        title: 'Playlist'
      },
      props: true,
      component: PrivatePlaylistPage
    },
    {
      path: '/subscriptions',
      name: 'subscriptions',
      meta: {
        title: 'Subscriptions'
      },
      component: SubscriptionsPage
    },
    {
      path: '/subscribedchannels',
      name: 'subscribedChannels',
      meta: {
        title: 'Channels'
      },
      component: SubscribedChannels
    },
    ...(process.env.SUPPORTS_LOCAL_API
      ? [{
          path: '/trending',
          name: 'trending',
          meta: {
            title: 'Trending'
          },
          component: Trending
        }]
      : []),
    {
      path: '/popular',
      name: 'popular',
      meta: {
        title: 'Most Popular'
      },
      component: Popular
    },
    {
      path: '/userplaylists',
      name: 'userPlaylists',
      meta: {
        title: 'Your Playlists'
      },
      component: PlaylistsPage
    },
    {
      path: '/history',
      name: 'history',
      meta: {
        title: 'History'
      },
      component: HistoryPage
    },
    {
      path: '/settings',
      name: 'settings',
      meta: {
        title: 'Settings'
      },
      component: Settings
    },
    {
      path: '/about',
      name: 'about',
      meta: {
        title: 'About'
      },
      component: About
    },
    {
      path: '/settings/profile',
      name: 'profileSettings',
      meta: {
        title: 'Profile Settings'
      },
      component: ProfileSettings
    },
    {
      path: '/search/:query',
      meta: {
        title: 'Search Results'
      },
      component: SearchPage
    },
    {
      path: '/playlist/:id',
      meta: {
        title: 'Playlist'
      },
      component: Playlist
    },
    {
      path: '/channel/:id/:currentTab?',
      meta: {
        title: 'Channel'
      },
      component: Channel
    },
    {
      path: '/watch/:id',
      meta: {
        title: 'Watch'
      },
      component: Watch
    },
    {
      path: '/shorts',
      meta: {
        title: 'Shorts'
      },
      component: Shorts
    },
    {
      path: '/shorts/:id',
      meta: {
        title: 'Shorts'
      },
      component: Watch
    },
    {
      path: '/hashtag/:hashtag',
      meta: {
        title: 'Hashtag'
      },
      component: Hashtag
    },
    {
      path: '/post/:id',
      meta: {
        title: 'Post',
      },
      component: Post
    }
  ],
  scrollBehavior(to, from, savedPosition) {
    // There the video lies above the page and does not move it
    if (process.env.IS_ANDROID && to.path.startsWith('/watch/')) { return false }

    return new Promise((resolve, reject) => {
      setTimeout(() => {
        if (savedPosition !== null) {
          resolve(savedPosition)
        } else {
          resolve({ left: 0, top: 0 })
        }
      }, 500)
    })
  }
})

if (process.env.IS_ELECTRON) {
  // Only the video a restored tab opens with starts paused, not one the user opens in it later
  router.afterEach((to) => {
    if (!to.path.startsWith('/watch/')) { window.ftElectron.takeStartPaused() }
  })
}

export default router
