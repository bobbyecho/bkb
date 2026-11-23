import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function prepareAutomaticImages(root) {
  const paths = [join(root, 'babel.config.js'), join(root, 'ImageScenario.js')];
  const originals = await Promise.all(paths.map((path) => readFile(path)));
  const restore = async () => {
    for (const [index, path] of paths.entries()) await writeFile(path, originals[index]);
  };
  try {
    let babel = originals[0]
      .toString()
      .replace(
        'plugins: [',
        "plugins: [[require.resolve('@bkb/core/images/babel'), {root: __dirname}],",
      );
    if (!babel.includes("require.resolve('@bkb/core/images/babel')")) {
      babel = babel.replace(
        'module.exports = {',
        "module.exports = {plugins: [[require.resolve('@bkb/core/images/babel'), {root: __dirname}]],",
      );
    }
    if (!babel.includes("require.resolve('@bkb/core/images/babel')"))
      throw new Error('Could not add the automatic Images plugin to this fixture.');
    let scenario = originals[1]
      .toString()
      .replace(
        "import {createTrackedImage} from '@bkb/core/images/react';",
        "import {installAutomaticImages} from '@bkb/core/images/automatic';",
      )
      .replace('{Image, ImageBackground,', '{Image, ImageBackground, PixelRatio,')
      .replace(/^const Tracked.* = createTrackedImage.*;\n/gm, '')
      .replace(/^const sourceLocation = .*;\n/gm, '')
      .replace(', bkbSource: sourceLocation', '')
      .replace(/platform: 'android'/g, "platform: 'android', instrumentation: 'babel-jsx'");
    scenario = scenario
      .replace(
        "<Image key={'control-' + stage} source={uri('/control.png')} style={{width: 24, height: 24}} />",
        "React.createElement(Image, {key: 'control-' + stage, source: uri('/control.png'), style: {width: 24, height: 24}})",
      )
      .replace(
        "<ExpoImage key={'expo-control-' + stage} source={uri('/control-expo.png')} style={{width: 24, height: 24}} />",
        "React.createElement(ExpoImage, {key: 'expo-control-' + stage, source: uri('/control-expo.png'), style: {width: 24, height: 24}})",
      )
      .replace(/TrackedExpoImage/g, 'ExpoImage')
      .replace(/TrackedBackground/g, 'ImageBackground')
      .replace(/TrackedImage/g, 'Image')
      .replace(
        'const logger =',
        'installAutomaticImages(diagnostics, {pixelRatio: PixelRatio.get()});\nconst logger =',
      );
    await writeFile(paths[0], babel);
    await writeFile(paths[1], scenario);
    return restore;
  } catch (error) {
    await restore();
    throw error;
  }
}
