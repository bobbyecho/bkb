module.exports = {
  presets: ['module:metro-react-native-babel-preset'],
  plugins: [
    [
      require.resolve('../../scripts/probes/source-metadata.cjs'),
      {root: __dirname},
    ],
  ],
};
