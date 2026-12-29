const { hash } = require('crypto')
const { join } = require('path')
const { readFileSync } = require('fs')

const path = join(__dirname, '../src/renderer/sigFrameScript.js')
const rawScript = readFileSync(path, 'utf8')

const script = require('terser').minify_sync({ [path]: rawScript }).code

const page = `<!doctype html><script>${script}</script>`

module.exports.sigFrameTemplateParameters = {
  sigFrameSrc: `data:text/html,${encodeURIComponent(page)}`,
  sigFrameSrcdoc: page.replaceAll('&', '&amp;').replaceAll('"', '&quot;'),
  sigFrameCspHash: `sha512-${hash('sha512', script, 'base64')}`
}
