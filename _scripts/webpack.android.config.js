const path = require('path')
const { readFileSync } = require('fs')
const webpack = require('webpack')
const HtmlWebpackPlugin = require('html-webpack-plugin')
const { VueLoaderPlugin } = require('vue-loader')
const MiniCssExtractPlugin = require('mini-css-extract-plugin')
const MinimizerPlugin = require('minimizer-webpack-plugin')
const ProcessLocalesPlugin = require('./ProcessLocalesPlugin')
const { sigFrameTemplateParameters } = require('./sigFrameConfig')

const root = (name) => path.join(__dirname, '..', name)
const android = (name) => root(`src/android/${name}`)
const version = readFileSync(root('android/gradle.properties'), 'utf8').match(/^tivitube\.version=(.+)$/m)[1]

const styles = [
  MiniCssExtractPlugin.loader,
  { loader: 'css-loader', options: { esModule: false } }
]

/** @type {import('webpack').Configuration} */
module.exports = {
  name: 'android',
  mode: process.env.NODE_ENV,
  devtool: false,
  entry: { renderer: [android('ftElectron.js'), root('src/renderer/main.js')] },
  infrastructureLogging: { level: 'none' },
  output: {
    scriptType: 'text/javascript',
    path: root('dist/android/tivitube'),
    filename: '[name].js',
    // Else the old styles stay in the package
    clean: true,
    copy: [
      { from: 'dist/botGuardScript.js', to: '.' }
    ]
  },
  module: {
    parser: { javascript: { exportsPresence: 'error' } },
    rules: [
      {
        test: /\.vue$/,
        loader: 'vue-loader'
      },
      {
        test: /\.css$/,
        use: styles,
        rules: [
          {
            resource: require.resolve('shaka-player/dist/controls.css'),
            use: path.join(__dirname, 'patch-shaka-player-loader.js')
          }
        ]
      },
      {
        test: /\.(png|jpe?g|gif|tif?f|bmp|webp|svg)(\?.*)?$/,
        type: 'asset/resource',
        generator: {
          filename: 'imgs/[name][ext]'
        }
      },
      {
        test: /\.(woff2?|eot|ttf|otf)(\?.*)?$/,
        type: 'asset/resource',
        generator: {
          filename: 'fonts/[name][ext]'
        }
      },
    ],
    generator: {
      json: {
        JSONParse: false
      }
    }
  },
  optimization: {
    minimizer: [
      new MinimizerPlugin({
        test: /\.(?:cs|j)s(\?.*)?$/i,
        minify: [
          {
            implementation: MinimizerPlugin.cssnanoMinify
          },
          {
            implementation: MinimizerPlugin.terserMinify,
            options: {
              compress: {
                // webpack sets passes to 2 in its default minimizer config too
                passes: 2
              }
            }
          }
        ]
      })
    ]
  },
  node: {
    __dirname: false,
    __filename: false
  },
  plugins: [
    new ProcessLocalesPlugin({ inputDir: root('static/locales'), outputDir: 'static/locales' }),
    new webpack.DefinePlugin({
      // For the packages
      'process.platform': "'android'",
      'process.env.APP_VERSION': JSON.stringify(version),
      __VUE_OPTIONS_API__: 'true',
      __VUE_PROD_DEVTOOLS__: 'false',
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
      __VUE_I18N_LEGACY_API__: 'false',
      __VUE_I18N_FULL_INSTALL__: 'false',
      __INTLIFY_PROD_DEVTOOLS__: 'false'
    }),
    new webpack.ProvidePlugin({ Buffer: ['buffer/', 'Buffer'], process: 'process/browser.js' }),
    new HtmlWebpackPlugin({
      filename: 'index.html',
      template: root('src/index.ejs'),
      templateParameters: sigFrameTemplateParameters
    }),
    new VueLoaderPlugin(),
    new MiniCssExtractPlugin({
      filename: '[name].[contenthash].css',
      chunkFilename: '[id].[contenthash].css',
    }),
  ],
  resolve: {
    alias: {
      // The few parts of Electron and Node that src/main uses
      electron$: android('electron.js'),
      fs$: android('fs.js'),
      path$: android('path.js'),

      'youtubei.js$': 'youtubei.js/web',

      // change to "shaka-player.ui-es2021.debug.js" to get debug logs (update jsconfig to get updated types)
      'shaka-player$': 'shaka-player/dist/shaka-player.ui-es2021.js',

      // Make @fortawesome/vue-fontawesome use the trimmed down API instead of the original @fortawesome/fontawesome-svg-core
      '@fortawesome/fontawesome-svg-core$': root('src/renderer/fontawesome-minimal.js')
    },
    extensions: ['.js', '.vue']
  },
  target: 'web',
}
