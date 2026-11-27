import { describe, expect, it } from 'vitest';
import { addPluginToJson, addPluginToScript } from '../packages/cli/src/init/babel-edit';

function edited(result: ReturnType<typeof addPluginToScript>): string {
  if (result.kind !== 'edited') throw new Error(`Expected an edit, got ${result.kind}`);
  return result.text;
}

describe('Babel config as a script', () => {
  it('appends to a multi-line plugins list in the file layout', () => {
    const source = `module.exports = {\n  presets: ['a'],\n  plugins: [\n    'one',\n    ['two', {x: 1}],\n  ],\n};\n`;
    expect(edited(addPluginToScript(source))).toBe(
      `module.exports = {\n  presets: ['a'],\n  plugins: [\n    'one',\n    ['two', {x: 1}],\n    '@bkbdev/core/babel',\n  ],\n};\n`,
    );
  });

  it('appends to a one-line list, fills an empty one and adds a missing plugins key', () => {
    expect(edited(addPluginToScript(`module.exports = { plugins: ['one'] };`))).toBe(
      `module.exports = { plugins: ['one', '@bkbdev/core/babel'] };`,
    );
    expect(edited(addPluginToScript(`module.exports = { plugins: [] };`))).toBe(
      `module.exports = { plugins: ['@bkbdev/core/babel'] };`,
    );
    expect(edited(addPluginToScript(`module.exports = {\n  presets: ['a'],\n};\n`))).toBe(
      `module.exports = {\n  presets: ['a'],\n  plugins: ['@bkbdev/core/babel'],\n};\n`,
    );
    expect(edited(addPluginToScript(`module.exports = {};`))).toBe(
      `module.exports = { plugins: ['@bkbdev/core/babel'] };`,
    );
  });

  it('follows the quote style, comments and the function form Expo uses', () => {
    const source = `// keep me\nmodule.exports = function (api) {\n  api.cache(true);\n  return {\n    presets: ["babel-preset-expo"],\n    plugins: ["x"],\n  };\n};\n`;
    expect(edited(addPluginToScript(source))).toBe(
      source.replace(`plugins: ["x"]`, `plugins: ["x", "@bkbdev/core/babel"]`),
    );
  });

  it('handles export default, a variable holding the config and an arrow function', () => {
    expect(edited(addPluginToScript(`export default { presets: [] };`))).toContain(
      `plugins: ['@bkbdev/core/babel']`,
    );
    expect(
      edited(addPluginToScript(`const config = { presets: [] };\nmodule.exports = config;`)),
    ).toContain(`plugins: ['@bkbdev/core/babel']`);
    expect(edited(addPluginToScript(`module.exports = (api) => ({ presets: [] });`))).toContain(
      `plugins: ['@bkbdev/core/babel']`,
    );
  });

  it('recognizes the plugin when it is already listed, with or without options', () => {
    expect(addPluginToScript(`module.exports = { plugins: ['@bkbdev/core/babel'] };`).kind).toBe(
      'present',
    );
    expect(
      addPluginToScript(
        `module.exports = { plugins: [['@bkbdev/core/babel', { source: false }]] };`,
      ).kind,
    ).toBe('present');
    expect(
      addPluginToScript(`module.exports = { plugins: [require.resolve('@bkbdev/core/babel')] };`)
        .kind,
    ).toBe('present');
  });

  it('adds the plugin after a computed plugins list', () => {
    const source = `module.exports = function (api) {\n  api.cache(true);\n  return {\n    plugins: process.env.NODE_ENV === "test" ? [] : ["./icons.js"]\n  };\n};\n`;
    expect(edited(addPluginToScript(source))).toBe(
      source.replace(
        `plugins: process.env.NODE_ENV === "test" ? [] : ["./icons.js"]`,
        `plugins: [...(process.env.NODE_ENV === "test" ? [] : ["./icons.js"]), "@bkbdev/core/babel"]`,
      ),
    );
    expect(edited(addPluginToScript(`module.exports = { plugins: basePlugins };`))).toBe(
      `module.exports = { plugins: [...(basePlugins), '@bkbdev/core/babel'] };`,
    );
  });

  it('does not add the plugin twice when a computed list already holds it', () => {
    const source = `const base = ['@bkbdev/core/babel'];\nmodule.exports = { plugins: base.concat([]) };`;
    expect(addPluginToScript(source).kind).toBe('present');
  });

  it('leaves dynamic or unparsable configs alone', () => {
    expect(addPluginToScript(`module.exports = makeConfig();`).kind).toBe('manual');
    expect(addPluginToScript(`module.exports = {{{`).kind).toBe('manual');
  });
});

describe('Babel config as JSON', () => {
  it('edits .babelrc, with comments, without reformatting', () => {
    const source = `{\n  // keep\n  "presets": ["a"],\n  "plugins": ["x"]\n}\n`;
    expect(edited(addPluginToJson(source, false))).toBe(
      `{\n  // keep\n  "presets": ["a"],\n  "plugins": ["x", "@bkbdev/core/babel"]\n}\n`,
    );
  });

  it('adds a quoted plugins key', () => {
    expect(edited(addPluginToJson(`{\n  "presets": ["a"]\n}\n`, false))).toBe(
      `{\n  "presets": ["a"],\n  "plugins": ["@bkbdev/core/babel"]\n}\n`,
    );
  });

  it('edits the "babel" key of package.json and reports a file without one', () => {
    const withKey = `{\n  "name": "app",\n  "babel": {\n    "presets": ["a"]\n  }\n}\n`;
    expect(edited(addPluginToJson(withKey, true))).toBe(
      `{\n  "name": "app",\n  "babel": {\n    "presets": ["a"],\n    "plugins": ["@bkbdev/core/babel"]\n  }\n}\n`,
    );
    expect(addPluginToJson(`{ "name": "app" }`, true).kind).toBe('absent');
  });
});
