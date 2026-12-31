import { createApp } from 'vue'
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome'
import {
  faArrowLeft,
  faCheck,
  faChevronRight,
  faCircleXmark,
  faClock,
  faDownload,
  faEllipsisVertical,
  faForward,
  faForwardStep,
  faGlobe,
  faImages,
  faList,
  faMicrophone,
  faMusic,
  faPause,
  faPlay,
  faPlus,
  faRandom,
  faRetweet,
  faSearch,
  faStepBackward,
  faStepForward,
  faSync,
  faTowerBroadcast,
  faVolumeHigh,
  faXmark
} from '@fortawesome/free-solid-svg-icons'
import i18n from './i18n/index'
import store from './store/index'
import { library } from './fontawesome-minimal'
import { youtubeIcons } from './youtube-icons'
import App from '../tv/App.vue'
import router from '../tv/router'
import '@fortawesome/fontawesome-svg-core/styles.css'

library.add(
  faArrowLeft,
  faCheck,
  faChevronRight,
  faCircleXmark,
  faClock,
  faDownload,
  faEllipsisVertical,
  faForward,
  faForwardStep,
  faGlobe,
  faImages,
  faList,
  faMicrophone,
  faMusic,
  faPause,
  faPlay,
  faPlus,
  faRandom,
  faRetweet,
  faSearch,
  faStepBackward,
  faStepForward,
  faSync,
  faTowerBroadcast,
  faVolumeHigh,
  faXmark,
  ...youtubeIcons
)

const app = createApp(App)
  .component('FontAwesomeIcon', FontAwesomeIcon)
  .use(router)
  .use(store)
  .use(i18n)

router.isReady().then(() => app.mount('#app'))
