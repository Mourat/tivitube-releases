const path = require('path')
const { readFileSync } = require('fs')
const webpack = require('webpack')
const config = require('./webpack.renderer.config')

const android = (name) => path.join(__dirname, '../src/android', name)
const version = readFileSync(path.join(__dirname, '../android/gradle.properties'), 'utf8').match(/^tivitube\.version=(.+)$/m)[1]

/** The pages for the Android app: those of the desktop app, with src/android in the place of Electron */

config.name = 'android'
config.entry = { renderer: [android('ftElectron.js'), path.join(__dirname, '../src/renderer/main.js')] }
config.output.path = path.join(__dirname, '../dist/android/tivitube')
// Else the old styles stay in the package
config.output.clean = true
config.output.copy = [
  ...config.output.copy ?? [],
  {
    from: 'static',
    to: 'static',
    globOptions: { ignore: ['**/.*', 'static/{locales,tabs,pwabuilder-sw.js,manifest.json}'] }
  },
  { from: 'dist/botGuardScript.js', to: '.' }
]

// The files are inside the app: nothing to save with a smaller transfer
config.plugins.find(({ constructor }) => constructor.name === 'ProcessLocalesPlugin').compress = false
Object.assign(config.plugins.find(plugin => plugin instanceof webpack.DefinePlugin).definitions, {
  'process.platform': "'android'",
  'process.env.IS_ANDROID': true,
  'process.env.IS_TV': true,
  'process.env.APP_VERSION': JSON.stringify(version)
})
config.plugins.push(new webpack.ProvidePlugin({ Buffer: ['buffer/', 'Buffer'], process: 'process/browser.js' }))

Object.assign(config.resolve.alias, {
  DB_HANDLERS_ELECTRON_RENDERER_OR_WEB$: path.join(__dirname, '../src/datastores/handlers/web.js'),
  electron$: android('electron.js'),
  fs$: android('fs.js'),
  path$: android('path.js')
})

// A TV has pages of its own, and no use for the parts of the phone that the shared code asks for
const source = (name) => path.join(__dirname, '../src', name)
const replaced = new Map([
  ['renderer/App.vue', 'tv/App.vue'],
  ['renderer/router/index', 'tv/router.js'],
  ['android/navigation', 'tv/navigation.js'],
  ...['cast', 'relay', 'CastPlayer.vue', 'offline/offline'].map(name => [`android/${name}`, 'tv/phone-only.js'])
].map(([from, to]) => [source(from), source(to)]))

config.plugins.push(new webpack.NormalModuleReplacementPlugin(/^\./, (result) => {
  const own = replaced.get(path.join(result.context, result.request).replace(/\.js$/, ''))
  if (own) { result.request = own }
}))

module.exports = config
