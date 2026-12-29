import shaka from 'shaka-player'

import i18n from '../../../i18n/index'
import { PlayerIcons } from '../../../../constants'

export class VoiceOverButton extends shaka.ui.Element {
  /**
   * @param {() => void} open
   * @param {HTMLElement} parent
   * @param {shaka.ui.Controls} controls
   */
  constructor(open, parent, controls) {
    super(parent, controls)

    /** @private */
    this.button_ = document.createElement('button')
    // eslint-disable-next-line no-new
    new shaka.ui.Icon(this.button_, PlayerIcons.RECORD_VOICE_OVER_FILLED)

    const label = document.createElement('label')
    label.classList.add('shaka-overflow-button-label', 'shaka-simple-overflow-button-label-inline')
    /** @private */
    this.nameSpan_ = document.createElement('span')
    label.appendChild(this.nameSpan_)
    this.button_.appendChild(label)
    this.parent.appendChild(this.button_)

    this.eventManager.listen(this.button_, 'click', () => {
      controls.hideSettingsMenus()
      open()
    })

    this.updateLocalizedStrings()
  }

  /** @override */
  updateLocalizedStrings() {
    const label = i18n.global.t('App.Yandex voice-over')
    this.nameSpan_.textContent = label
    this.button_.ariaLabel = label
  }
}
