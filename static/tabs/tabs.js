const TEXTS = navigator.language.startsWith('ru')
  ? { new: 'Новая вкладка', close: 'Закрыть вкладку', reload: 'Обновить страницу', back: 'Назад', forward: 'Вперёд', mute: 'Выключить звук вкладки', unmute: 'Включить звук вкладки', update: 'Обновить', updating: 'Устанавливается…', updateTitle: 'Установить версию {version} и перезапустить программу' }
  : { new: 'New tab', close: 'Close tab', reload: 'Reload page', back: 'Back', forward: 'Forward', mute: 'Mute tab', unmute: 'Unmute tab', update: 'Update', updating: 'Installing…', updateTitle: 'Install version {version} and restart the app' }

// Material Symbols, 24px
const ICONS = {
  add: 'M440-440H200v-80h240v-240h80v240h240v80H520v240h-80v-240Z',
  back: 'm313-440 224 224-57 56-320-320 320-320 57 56-224 224h487v80H313Z',
  forward: 'M647-440H160v-80h487L423-744l57-56 320 320-320 320-57-56 224-224Z',
  close: 'm256-200-56-56 224-224-224-224 56-56 224 224 224-224 56 56-224 224 224 224-56 56-224-224-224 224Z',
  reload: 'M480-160q-134 0-227-93t-93-227q0-134 93-227t227-93q69 0 132 28.5T720-690v-110h80v280H520v-80h168q-32-56-87.5-88T480-720q-100 0-170 70t-70 170q0 100 70 170t170 70q77 0 139-44t87-116h84q-28 106-114 173t-196 67Z',
  volume: 'M560-131v-82q90-26 145-100t55-168q0-94-55-168T560-749v-82q124 28 202 125.5T840-481q0 127-78 224.5T560-131ZM120-360v-240h160l200-200v640L280-360H120Zm440 40v-322q47 22 73.5 66t26.5 96q0 51-26.5 94.5T560-320Z',
  muted: 'M792-56 671-177q-25 16-53 27.5T560-131v-82q14-5 27.5-10t25.5-12L480-368v208L280-360H120v-240h128L56-792l56-56 736 736-56 56Zm-8-232-58-58q17-31 25.5-65t8.5-70q0-94-55-168T560-749v-82q124 28 202 125.5T840-481q0 53-14.5 102T784-288ZM650-422l-90-90v-130q47 22 73.5 66t26.5 96q0 15-2.5 29.5T650-422ZM480-592 376-696l104-104v208Z'
}

function button(icon, title, onClick) {
  const element = document.createElement('button')
  element.type = 'button'
  element.title = title
  element.setAttribute('aria-label', title)
  element.innerHTML = `<svg viewBox="0 -960 960 960"><path d="${ICONS[icon]}"/></svg>`
  element.addEventListener('click', event => {
    event.stopPropagation()
    onClick()
  })
  return element
}

const list = document.getElementById('tabs')
document.body.classList.add(window.tabs.platform)
document.getElementById('new').replaceWith(Object.assign(button('add', TEXTS.new, () => window.tabs.action('new')), { id: 'new' }))

let activeId = null
const back = button('back', TEXTS.back, () => window.tabs.action('back', activeId))
const forward = button('forward', TEXTS.forward, () => window.tabs.action('forward', activeId))
document.getElementById('history').append(back, forward)

const update = document.getElementById('update')
update.addEventListener('click', () => window.tabs.action('update'))
window.tabs.onUpdate((version, installing) => {
  update.textContent = installing ? TEXTS.updating : TEXTS.update
  update.disabled = installing
  update.title = TEXTS.updateTitle.replace('{version}', version)
  update.hidden = false
})

// The tabs are drawn again while a page loads, so the turn goes on in the new button
let turned = { id: null, at: 0 }

function turn(reload) {
  const [icon] = reload.children
  icon.animate({ rotate: ['0deg', '360deg'] }, { duration: 600, easing: 'ease-in-out' }).currentTime = performance.now() - turned.at
}

let draggedId = null
let drawn = ''

window.tabs.onState(tabs => {
  // A new element under the mouse loses its tooltip
  const state = JSON.stringify(tabs)
  if (state === drawn) { return }
  drawn = state

  const activeTab = tabs.find(({ active }) => active)
  activeId = activeTab?.id
  back.disabled = !activeTab?.canGoBack
  forward.disabled = !activeTab?.canGoForward

  list.replaceChildren(...tabs.map(({ id, title, active, muted, audible }, index) => {
    const tab = document.createElement('div')
    tab.className = active ? 'tab active' : 'tab'
    tab.title = title
    tab.tabIndex = 0
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-selected', active)
    tab.draggable = true

    const label = document.createElement('span')
    label.className = 'title'
    label.textContent = title

    if (muted || audible) {
      tab.append(button(muted ? 'muted' : 'volume', muted ? TEXTS.unmute : TEXTS.mute, () => window.tabs.action('mute', id)))
    }
    const reload = button('reload', TEXTS.reload, () => {
      turned = { id, at: performance.now() }
      turn(reload)
      window.tabs.action('reload', id)
    })
    reload.className = 'reload'
    if (id === turned.id) { turn(reload) }
    const close = button('close', TEXTS.close, () => window.tabs.action('close', id))
    close.className = 'close'
    tab.append(label, reload, close)

    tab.addEventListener('click', () => window.tabs.action('activate', id))
    tab.addEventListener('mousedown', event => {
      // Otherwise a middle click starts scrolling
      if (event.button === 1) { event.preventDefault() }
    })
    tab.addEventListener('auxclick', event => {
      if (event.button === 1) { window.tabs.action('close', id) }
    })
    tab.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target === tab) { window.tabs.action('activate', id) }
    })
    tab.addEventListener('dragstart', () => { draggedId = id })
    tab.addEventListener('dragover', event => event.preventDefault())
    tab.addEventListener('drop', () => {
      if (draggedId !== null && draggedId !== id) { window.tabs.action('move', draggedId, index) }
      draggedId = null
    })

    return tab
  }))
})
