module.exports = {
  presets: ['babel-preset-expo'],
  plugins: [
    ['@bkb/core/babel', { source: false }],
    [require.resolve('../../scripts/probes/source-metadata.cjs'), { root: __dirname }],
  ],
};
