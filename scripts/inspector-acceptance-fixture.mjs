import { readFile, writeFile, mkdir, unlink, rm } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
export async function prepareInspectorAcceptance(fixture, setup, cleanup) {
  const shared = resolve('packages', '.bkb-inspector-' + Date.now());
  await mkdir(shared);
  cleanup.push(() => rm(shared, { recursive: true, force: true }));
  await writeFile(
    join(shared, 'SharedLeaf.js'),
    await readFile('scripts/probes/inspector-shared.js'),
  );
  const file = join(fixture.root, 'InspectorAcceptance.js');
  const source = (await readFile('scripts/probes/inspector-acceptance.js', 'utf8'))
    .replace('__BKB_SETUP__', setup)
    .replace('./__BKB_SHARED__', relative(fixture.root, join(shared, 'SharedLeaf')));
  await writeFile(file, source, { flag: 'wx' });
  cleanup.push(() => unlink(file));
  await writeFile(join(fixture.root, 'App.js'), "export {default} from './InspectorAcceptance';\n");
  const babel = join(fixture.root, 'babel.config.js');
  const originalBabel = await readFile(babel);
  cleanup.push(() => writeFile(babel, originalBabel));
  await writeFile(
    babel,
    originalBabel
      .toString()
      .replace(
        /root:\s*__dirname/g,
        'root: __dirname, sourceRoots: [' + JSON.stringify(shared) + ']',
      ),
  );
  const metro = join(fixture.root, 'metro.config.js');
  const originalMetro = await readFile(metro).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  cleanup.push(() => (originalMetro ? writeFile(metro, originalMetro) : unlink(metro)));
  const base = originalMetro
    ? originalMetro.toString().replace('module.exports =', 'const base =')
    : "const base = require('expo/metro-config').getDefaultConfig(__dirname);";
  await writeFile(
    metro,
    base +
      '\nmodule.exports = {...base, watchFolders: [...(base.watchFolders || []), ' +
      JSON.stringify(shared) +
      "], resolver: {...base.resolver, extraNodeModules: {...(base.resolver && base.resolver.extraNodeModules), react: require('path').join(__dirname, 'node_modules/react'), 'react-native': require('path').join(__dirname, 'node_modules/react-native')}}};\n",
  );
  return { sharedFile: join(shared, 'SharedLeaf.js'), sourceFile: file };
}
