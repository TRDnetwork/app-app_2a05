const path = require('path');
const nodeExternals = require('webpack-node-externals');
const SentryWebpackPlugin = require('@sentry/webpack-plugin');

module.exports = {
  entry: './src/server.ts',
  target: 'node',
  node: {
    __dirname: false,
    __filename: false,
  },
  externals: [nodeExternals()],
  module: {
    rules: [
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/,
      },
    ],
  },
  resolve: {
    extensions: ['.ts', '.js'],
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'server.js',
  },
  plugins: [
    new SentryWebpackPlugin({
      org: 'trd-network',
      project: 'shiftpilot',
      authToken: process.env.SENTRY_AUTH_TOKEN,
      include: './dist',
      ignore: ['node_modules', 'webpack.config.js'],
      release: `shiftpilot-backend@${process.env.npm_package_version || '1.0.0'}`,
    }),
  ],
};