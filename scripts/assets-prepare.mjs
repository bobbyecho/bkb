import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
const { prepareAssetManifest } = createRequire(import.meta.url)(
  '../apps/desktop/dist/assets-tools.cjs',
);
const { values } = parseArgs({
  options: {
    project: { type: 'string' },
    directory: { type: 'string' },
    bundle: { type: 'string' },
    map: { type: 'string' },
    assets: { type: 'string' },
    configuration: { type: 'string' },
    platform: { type: 'string', default: 'android' },
    mode: { type: 'string', default: 'production' },
    format: { type: 'string', default: 'javascript' },
  },
});
for (const name of ['project', 'directory', 'bundle', 'configuration'])
  if (!values[name]) throw new Error('Missing --' + name);
if (
  !['android', 'ios'].includes(values.platform) ||
  !['production', 'development'].includes(values.mode) ||
  !['javascript', 'hermes-bytecode'].includes(values.format)
)
  throw new Error('Invalid platform, mode or format.');
const filename = await prepareAssetManifest({
  project: values.project,
  directory: values.directory,
  bundle: values.bundle,
  map: values.map,
  assetsDirectory: values.assets,
  platform: values.platform,
  mode: values.mode,
  format: values.format,
  configuration: values.configuration,
});
console.log('Import this manifest in BKB Assets: ' + filename);
