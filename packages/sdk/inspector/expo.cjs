const { withPodfile } = require('expo/config-plugins');
const { dirname, relative, join } = require('node:path');

function rubyString(value) {
  return "'" + value.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
}
function configurePodfile(contents, podPath) {
  if (contents.includes("pod 'BKBInspector'")) return contents;
  const target = /^target\s+['"][^'"\r\n]+['"]\s+do\s*$/m;
  if (!target.test(contents))
    throw new Error('BKBInspector requires an application target in the Expo Podfile.');
  return contents.replace(
    target,
    (line) =>
      line +
      "\n  pod 'BKBInspector', :path => " +
      rubyString(podPath) +
      ", :configurations => ['Debug']",
  );
}
module.exports = function withBkbInspector(config) {
  return withPodfile(config, (context) => {
    const sdk = dirname(
      require.resolve('@bkbdev/core/package.json', { paths: [context.modRequest.projectRoot] }),
    );
    const podPath = relative(context.modRequest.platformProjectRoot, join(sdk, 'inspector'));
    context.modResults.contents = configurePodfile(context.modResults.contents, podPath);
    return context;
  });
};
