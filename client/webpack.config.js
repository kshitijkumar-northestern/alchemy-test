import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import webpack from 'webpack'
import HtmlWebpackPlugin from 'html-webpack-plugin'
import CopyWebpackPlugin from 'copy-webpack-plugin'
import MiniCssExtractPlugin from 'mini-css-extract-plugin'
import CssMinimizerPlugin from 'css-minimizer-webpack-plugin'
import ReactRefreshWebpackPlugin from '@pmmmwh/react-refresh-webpack-plugin'

const require = createRequire(import.meta.url)
const root = path.dirname(fileURLToPath(import.meta.url))

// Read from the shell environment (webpack doesn't load .env files); see .env.example.
const API_BASE_URL = process.env.API_BASE_URL || ''
const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:8000'

export default (_env, argv) => {
  const isDev = argv.mode !== 'production'

  return {
    mode: isDev ? 'development' : 'production',
    entry: './src/main.jsx',
    output: {
      path: path.resolve(root, 'dist'),
      filename: isDev ? 'assets/[name].js' : 'assets/[name].[contenthash:8].js',
      publicPath: '/',
      clean: true,
    },
    resolve: { extensions: ['.js', '.jsx'] },
    // No production source maps: they would publish the full source next to the bundle.
    devtool: isDev ? 'eval-cheap-module-source-map' : false,

    module: {
      rules: [
        {
          test: /\.jsx?$/,
          exclude: /node_modules/,
          use: {
            loader: 'babel-loader',
            options: {
              cacheDirectory: true,
              presets: [
                '@babel/preset-env',
                ['@babel/preset-react', { runtime: 'automatic', development: isDev }],
              ],
              plugins: isDev ? [require.resolve('react-refresh/babel')] : [],
            },
          },
        },
        {
          test: /\.css$/,
          use: [isDev ? 'style-loader' : MiniCssExtractPlugin.loader, 'css-loader'],
        },
      ],
    },

    plugins: [
      new HtmlWebpackPlugin({ template: './index.html' }),
      // Empty means same origin: the browser calls /api on whatever serves the app.
      new webpack.DefinePlugin({ 'process.env.API_BASE_URL': JSON.stringify(API_BASE_URL) }),
      isDev && new ReactRefreshWebpackPlugin(),
      !isDev && new MiniCssExtractPlugin({ filename: 'assets/[name].[contenthash:8].css' }),
      !isDev && new CopyWebpackPlugin({ patterns: [{ from: 'public', to: '.' }] }),
    ].filter(Boolean),

    optimization: {
      minimizer: ['...', new CssMinimizerPlugin()],
      splitChunks: { chunks: 'all' },
    },

    // Budgets sit just above today's sizes so a warning means a real regression:
    // entry is React + react-markdown + libraries.dev effects (border-beam, thinking-orbs,
    // voice-glow), ~175 KB gzip; Recharts loads lazily with Analytics.
    performance: {
      maxEntrypointSize: 620 * 1024,
      maxAssetSize: 530 * 1024,
    },

    devServer: {
      port: 5173,
      hot: true,
      historyApiFallback: true,
      static: { directory: path.resolve(root, 'public') },
      proxy: [
        {
          context: ['/api', '/health'],
          target: BACKEND_URL,
          changeOrigin: true,
          on: {
            // Backend down: drop the connection instead of answering 504, so the app shows
            // its "server unreachable" state just as it does when calling the API directly.
            error: (_err, _req, res) => res.destroy(),
          },
        },
      ],
    },
  }
}
