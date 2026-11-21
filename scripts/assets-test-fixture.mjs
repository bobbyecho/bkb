import { mkdir, writeFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const digest = (value) => createHash('sha256').update(value).digest('hex');

export async function createAssetFixture(directory, name = 'asset-app') {
  const root = join(directory, name);
  await mkdir(root, { recursive: true });
  const canonical = await realpath(root);
  await mkdir(join(root, 'node_modules/react-native'), { recursive: true });
  await mkdir(join(root, 'modules'));
  await writeFile(
    join(root, 'package.json'),
    JSON.stringify({ name, dependencies: { 'react-native': '0.70.15' } }),
  );
  await writeFile(
    join(root, 'node_modules/react-native/package.json'),
    JSON.stringify({ name: 'react-native', version: '0.70.15' }),
  );
  await writeFile(join(root, 'index.js'), 'console.info("entry");\n');
  await writeFile(join(root, 'slow.js'), 'console.info("slow");\n');
  for (let index = 0; index < 55; index++)
    await writeFile(
      join(root, 'modules', `module-${index}.js`),
      `console.info(${JSON.stringify('Module ' + index)});\n`,
    );
  await writeFile(join(root, 'node_modules/react-native/cli.js'), fakeCliSource);
  const manifest = await writeTestManifest(canonical, join(directory, name + '-artifact'));
  const project = {
    id: 'shared-logical-project',
    workspaceId: name,
    root: canonical,
    name,
    token: name.repeat(8),
    framework: 'react-native',
    reactNativeVersion: '0.70.15',
    metroEndpoints: [],
  };
  return { root: canonical, manifest, project };
}
export async function writeTestManifest(root, directory) {
  await mkdir(directory, { recursive: true });
  const source = join(root, 'modules/module-0.js');
  const { readFile } = await import('node:fs/promises');
  const bundle = await readFile(source, 'utf8');
  const map = JSON.stringify({
    version: 3,
    file: 'main.jsbundle',
    names: [],
    sources: [source],
    sourcesContent: [bundle],
    mappings: 'AAAA',
  });
  await writeFile(join(directory, 'main.jsbundle'), bundle);
  await writeFile(join(directory, 'main.jsbundle.map'), map);
  await writeFile(join(directory, 'first.png'), 'identical asset');
  await writeFile(join(directory, 'second.png'), 'identical asset');
  const manifest = {
    schemaVersion: 1,
    workspaceRoot: root,
    build: {
      id: 'imported-build',
      label: 'Imported verification build',
      platform: 'android',
      mode: 'production',
      framework: 'react-native',
      format: 'javascript',
      configurationSha256: digest('test'),
      reactNativeVersion: '0.70.15',
    },
    bundle: { path: 'main.jsbundle', sha256: digest(bundle) },
    sourceMap: { path: 'main.jsbundle.map', sha256: digest(map) },
    assets: ['first.png', 'second.png'].map((path) => ({
      path,
      logicalName: path,
      sha256: digest('identical asset'),
      platform: 'android',
      scale: 1,
    })),
  };
  const file = join(directory, 'bkb-assets.json');
  await writeFile(file, JSON.stringify(manifest));
  return file;
}
const fakeCliSource = `
const fs = require('fs'); const path = require('path');
const args = process.argv.slice(2); const value = name => args[args.indexOf(name) + 1];
const root = process.cwd();
if (value('--entry-file') === 'slow.js') {
  const {spawn} = require('child_process');
  const heartbeat = path.join(root, 'child-heartbeat');
  const child = spawn(process.execPath, ['-e', 'process.on("SIGTERM",()=>{});setInterval(()=>require("fs").writeFileSync(process.argv[1],String(Date.now())),50)', heartbeat], {stdio:'ignore'});
  fs.writeFileSync(path.join(root, 'bundle-pids.json'), JSON.stringify({parent:process.pid, child:child.pid}));
  process.on('SIGTERM',()=>{}); setInterval(()=>{},1000);
} else {
  const bundleFile = value('--bundle-output'); const mapFile = value('--sourcemap-output'); const assets = value('--assets-dest');
  fs.mkdirSync(path.dirname(bundleFile), {recursive:true}); fs.mkdirSync(assets, {recursive:true});
  const sources = Array.from({length:55},(_,index)=>path.join(root,'modules','module-'+index+'.js'));
  const contents = sources.map(file=>fs.readFileSync(file,'utf8'));
  fs.writeFileSync(bundleFile,contents.join(''));
  fs.writeFileSync(mapFile,JSON.stringify({version:3,file:path.basename(bundleFile),names:[],sources,sourcesContent:contents,mappings:sources.map((_,index)=>index?'ACAA':'AAAA').join(';')}));
  fs.writeFileSync(path.join(assets,'generated.png'),'generated asset');
}
`;
