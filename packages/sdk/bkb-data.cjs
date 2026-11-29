'use strict';
const { existsSync, readFileSync, realpathSync } = require('node:fs');
const { join } = require('node:path');
const { homedir } = require('node:os');

// Where the BKB desktop app keeps its data: `BKB_DATA_DIR` when set, else the installed app's
// folder, then a development build's (still named "Electron"). The CLI has the same list.
function dataFolders(env, platform, home) {
  if (env.BKB_DATA_DIR) return [env.BKB_DATA_DIR];
  const names = ['BKB', 'Electron'];
  if (platform === 'darwin')
    return names.map((name) => join(home, 'Library', 'Application Support', name));
  if (platform === 'win32')
    return names.map((name) => join(env.APPDATA || join(home, 'AppData', 'Roaming'), name));
  return names.map((name) => join(env.XDG_CONFIG_HOME || join(home, '.config'), name));
}

function resolved(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// What BKB holds for this project folder: its token, and its listener address when that is not
// the default one. The entry must match both the folder and the project ID of the file, so
// another clone of the same repository (same ID, other folder) never lends its token. Null
// when BKB's data has no such project, for example on CI or a machine without BKB.
function bkbEntry(root, projectId, options = {}) {
  const env = options.env || process.env;
  const folders = dataFolders(env, options.platform || process.platform, options.home || homedir());
  const wanted = resolved(root);
  for (const folder of folders) {
    let rows;
    try {
      rows = JSON.parse(readFileSync(join(folder, 'projects.json'), 'utf8'));
    } catch {
      continue;
    }
    if (!Array.isArray(rows)) continue;
    const row = rows.find(
      (entry) =>
        entry &&
        typeof entry.root === 'string' &&
        entry.id === projectId &&
        resolved(entry.root) === wanted,
    );
    if (row && typeof row.token === 'string' && row.token)
      return {
        token: row.token,
        ...(typeof row.listenerEndpoint === 'string' ? { endpoint: row.listenerEndpoint } : {}),
      };
  }
  return null;
}

const quoted = (value) => JSON.stringify(value);

// The expression that becomes `config` in the registration: the project's file, plus what BKB
// keeps for it (the token, and the listener address when it is not the default one). A value
// in the file wins, so a developer can override the address. Without the file, or without a
// token from BKB or from the file, this machine is not paired: `null`.
function configSource(root, configPath, options) {
  if (!existsSync(configPath)) return 'null';
  let file;
  try {
    file = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch {
    return 'null';
  }
  const entry = bkbEntry(root, file.projectId, options);
  if (!entry)
    return typeof file.token === 'string' ? 'require(' + quoted(configPath) + ')' : 'null';
  const fromBkb = { token: entry.token };
  if (entry.endpoint) fromBkb.connection = { endpoint: entry.endpoint };
  return 'Object.assign({}, ' + quoted(fromBkb) + ', require(' + quoted(configPath) + '))';
}

module.exports = { bkbEntry, configSource, dataFolders };
