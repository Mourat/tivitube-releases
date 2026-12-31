const { readFileSync } = require('fs')
const { load: loadYaml } = require('js-yaml')

const PLUGIN_NAME = 'ProcessLocalesPlugin'

/** Turns the YAML files of the languages into JSON files */
class ProcessLocalesPlugin {
  /** @param {{ inputDir: string, outputDir: string }} options */
  constructor({ inputDir, outputDir }) {
    this.outputDir = outputDir

    /** @type {Map<string, any>} */
    this.locales = new Map()

    for (const locale of JSON.parse(readFileSync(`${inputDir}/activeLocales.json`))) {
      this.locales.set(locale, loadYaml(readFileSync(`${inputDir}/${locale}.yaml`, 'utf-8')))
    }
  }

  /** @param {import('webpack').Compiler} compiler  */
  apply(compiler) {
    const { Compilation, sources } = compiler.webpack

    compiler.hooks.thisCompilation.tap(PLUGIN_NAME, (compilation) => {
      compilation.hooks.processAssets.tap({
        name: PLUGIN_NAME,
        stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL
      }, () => {
        for (const [locale, data] of this.locales) {
          this.removeEmptyValues(data)
          compilation.emitAsset(`${this.outputDir}/${locale}.json`, new sources.RawSource(JSON.stringify(data)), { minimized: true })
        }
      })
    })
  }

  /**
   * vue-i18n doesn't fallback if the translation is an empty string
   * so we want to get rid of them and also remove the empty objects that can get left behind
   * if we've removed all the keys and values in them
   * @param {object|string} data
   */
  removeEmptyValues(data) {
    for (const key of Object.keys(data)) {
      const value = data[key]
      if (typeof value === 'object') {
        this.removeEmptyValues(value)
      }

      if (!value || (typeof value === 'object' && Object.keys(value).length === 0)) {
        delete data[key]
      }
    }
  }
}

module.exports = ProcessLocalesPlugin
