module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [
    ['@bkb/core/babel', { source: false, bkbPlugins: ['@bkb/plugin-renders'] }],
    [require.resolve('../../scripts/probes/source-metadata.cjs'), { root: __dirname }],
  ],
};
