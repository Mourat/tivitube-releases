import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

import { needsWifi, offline } from './offline'

/** Why nothing is loading now, empty when all is well */
export function useOfflineNote() {
  const { t } = useI18n()
  return computed(() => {
    if (needsWifi.value) { return offline.network.online ? t('App.Waits for wifi') : t('App.Waits for internet') }
    return offline.isRefused ? t('App.Download refused') : ''
  })
}
