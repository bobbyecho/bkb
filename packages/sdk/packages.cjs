'use strict';
const { existsSync, readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');

// The file Metro loads for a package: its `react-native` entry when it names one, else `main`.
function metroEntry(root, name) {
  const manifestPath = require.resolve(name + '/package.json', { paths: [root] });
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const field =
    typeof manifest['react-native'] === 'string' ? manifest['react-native'] : manifest.main;
  const base = join(dirname(manifestPath), field || 'index.js');
  const found = ['', '.js', '.ts', '.tsx', '/index.js'].map((tail) => base + tail).find(existsSync);
  return { entry: found || require.resolve(name, { paths: [root] }), version: manifest.version };
}

// A package the project has installed, or null. Detection reads the installed package, so a
// library that is only listed but not installed is ignored.
function installed(root, name) {
  try {
    return metroEntry(root, name);
  } catch {
    return null;
  }
}

// One file inside an installed package, or null. Read from the package folder so that a
// package `exports` map does not hide it.
function installedFile(root, name, file) {
  try {
    const manifestPath = require.resolve(name + '/package.json', { paths: [root] });
    const entry = join(dirname(manifestPath), file);
    const version = JSON.parse(readFileSync(manifestPath, 'utf8')).version;
    return existsSync(entry) ? { entry, version } : null;
  } catch {
    return null;
  }
}

function isLibrary(entry) {
  return (
    entry &&
    typeof entry.package === 'string' &&
    entry.package.length > 0 &&
    (entry.module === undefined || (typeof entry.module === 'string' && entry.module.length > 0)) &&
    (entry.load === undefined || entry.load === false)
  );
}

function resolveLibrary(root, library) {
  if (library.module) return installedFile(root, library.package, library.module);
  const found = installed(root, library.package);
  // `"load": false`: the plugin needs the version only and reaches the library another way.
  return found && library.load === false ? { entry: null, version: found.version } : found;
}

// The SQLite libraries a listed BKB plugin works with, declared in its package.json:
//   "bkb": { "sqlite": [{ "package": "expo-sqlite" }, { "package": "x", "module": "lib/core.js" }] }
// Each one the project has installed is returned with its version and the file to load: the
// package entry, `module` inside the package, or nothing with `"load": false`. Resolved from the
// project root, so an isolated package layout (pnpm) works. A library listed by two plugins is
// returned once.
function pluginLibraries(root, packageNames) {
  const found = new Map();
  for (const packageName of packageNames) {
    const manifestPath = require.resolve(packageName + '/package.json', { paths: [root] });
    const declared = JSON.parse(readFileSync(manifestPath, 'utf8')).bkb?.sqlite;
    if (declared === undefined) continue;
    if (!Array.isArray(declared) || !declared.every(isLibrary))
      throw new Error(packageName + ': "bkb.sqlite" in package.json is not a list of libraries.');
    for (const library of declared) {
      if (found.has(library.package)) continue;
      const resolved = resolveLibrary(root, library);
      if (resolved) found.set(library.package, { package: library.package, ...resolved });
    }
  }
  return [...found.values()];
}

module.exports = { metroEntry, installed, pluginLibraries };
