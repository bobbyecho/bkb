module.exports = {
  // JSC supports Symbol; Metro 0.58's fallback stops the remaining Babel traversal.
  presets: [
    [
      'module:metro-react-native-babel-preset',
      {unstable_disableES6Transforms: true},
    ],
  ],
  plugins: ['@bkbdev/core/babel'],
};
