/**
 * Lets a debug build in the emulator run without YouTube: the emulator gets a proxy that leads every address to
 * the made-up answers. For checks of the interface.
 *
 *   node tests/offline/android.mjs certificate   once, before the debug build: that build trusts it
 *   node tests/offline/android.mjs <serial of the emulator>
 *
 * The proxy is for the whole emulator, and is taken away at the end.
 * Needs `openssl` and `adb`.
 *
 * OFFLINE_SPEED=<file with a number> sends the video as YouTube does, at so many kbit/s, see sabr.mjs.
 * OFFLINE_FORBIDDEN=<file with a number> refuses so many pieces of the next videos with 403. The word
 * "session" in it refuses all that were asked for without the account, "account" all the others.
 * OFFLINE_SLOW=<part of an address> answers there only after 15 s. OFFLINE_REFUSED=1 refuses every video
 * that is asked for without the account.
 * OFFLINE_UPDATE=<package file, named as on the download page> offers it as version 99.0.0.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { connect } from 'node:net'
import { fileURLToPath } from 'node:url'

import { offlineServer } from './server.mjs'

const PROXY_PORT = 8899
const NAMES = ['youtube.com', '*.youtube.com', '*.googlevideo.com', '*.ytimg.com', '*.ggpht.com', '*.google.com', 'github.com', 'api.github.com', 'media.test', '*.yandex.ru', 'api.browser.yandex.ru', '*.ajay.app']

const file = (name) => fileURLToPath(new URL(name, import.meta.url))
const folder = file('../../.tmp/offline/')
const trusted = file('../../android/app/src/debug/res/raw/offline_ca.pem')
const openssl = (...parameters) => execFileSync('openssl', parameters, { stdio: 'ignore', cwd: folder })

if (process.argv[2] === 'certificate') {
  mkdirSync(folder, { recursive: true })
  mkdirSync(file('../../android/app/src/debug/res/raw/'), { recursive: true })
  writeFileSync(`${folder}names`, `subjectAltName=${NAMES.map(name => `DNS:${name}`).join(',')}\nextendedKeyUsage=serverAuth\n`)
  openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '365', '-subj', '/CN=TiviTube offline tests', '-keyout', 'ca.key', '-out', trusted)
  openssl('req', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=offline', '-keyout', 'key.pem', '-out', 'request')
  openssl('x509', '-req', '-in', 'request', '-CA', trusted, '-CAkey', 'ca.key', '-CAserial', 'serial', '-CAcreateserial', '-days', '365', '-extfile', 'names', '-out', 'cert.pem')
  // Nobody can make another certificate that the debug build trusts
  rmSync(`${folder}ca.key`)
} else {
  const adb = (...parameters) => execFileSync('adb', ['-s', process.argv[2], 'shell', ...parameters])

  const server = offlineServer({ key: readFileSync(`${folder}key.pem`), cert: readFileSync(`${folder}cert.pem`) })
  const proxy = createServer((_, response) => response.writeHead(404).end())
  proxy.on('connect', ({ url }, client) => {
    // OFFLINE_YANDEX=real: only the voice-over goes to its real server
    const isReal = process.env.OFFLINE_YANDEX === 'real' && url === 'api.browser.yandex.ru:443'
    const upstream = connect(isReal ? 443 : server.address().port, isReal ? 'api.browser.yandex.ru' : '127.0.0.1', () => client.write('HTTP/1.1 200 OK\r\n\r\n'))
    client.pipe(upstream).pipe(client)
    client.on('error', () => upstream.destroy())
    upstream.on('error', () => client.destroy())
  })

  server.listen(0, '127.0.0.1')
  proxy.listen(PROXY_PORT, '127.0.0.1', () => adb('settings', 'put', 'global', 'http_proxy', `10.0.2.2:${PROXY_PORT}`))
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => {
      adb('settings', 'put', 'global', 'http_proxy', ':0')
      process.exit()
    })
  }
}
