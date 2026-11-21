module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [[require.resolve('../../scripts/probes/source-metadata.cjs'), { root: __dirname }]],
};
