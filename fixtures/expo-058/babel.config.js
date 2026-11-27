module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [
    ['@bkbdev/core/babel', { source: false, bkbPlugins: ['@bkbdev/plugin-renders'] }],
    [require.resolve('../../scripts/probes/source-metadata.cjs'), { root: __dirname }],
  ],
};
