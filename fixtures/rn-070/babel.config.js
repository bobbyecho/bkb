module.exports = {
  presets: ['module:metro-react-native-babel-preset'],
  plugins: [
    // The probe's own source metadata plugin below stays; BKB's plugin only registers.
    ['@bkbdev/core/babel', {source: false}],
    [
      require.resolve('../../scripts/probes/source-metadata.cjs'),
      {root: __dirname},
    ],
  ],
};
