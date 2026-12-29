/**
 * The two small files with the sign-ins, for src/main/account.js and src/main/yandex.js.
 * shortcut: the page can read them, on the desktop only the main process can. Move them to Android when a page shows foreign scripts.
 */

const key = (name) => `file:${name}`

export function readFileSync(name) {
  const text = localStorage.getItem(key(name))
  if (text === null) { throw Object.assign(new Error('No such file'), { code: 'ENOENT' }) }
  return text
}

export function writeFileSync(name, text) {
  localStorage.setItem(key(name), text)
}

export function rmSync(name) {
  localStorage.removeItem(key(name))
}
