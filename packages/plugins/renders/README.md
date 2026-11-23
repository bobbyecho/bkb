# @bkb/plugin-renders

Re-renders for the BKB desktop. Install it next to `@bkb/core`, then list it in the Babel
plugin options and restart Metro with `--reset-cache`:

```js
// babel.config.js
plugins: [['@bkb/core/babel', { bkbPlugins: ['@bkb/plugin-renders'] }]],
```

The plugin registers a render observer; tracking starts only when you press Start in the
Re-renders tool. Release builds never load it.
