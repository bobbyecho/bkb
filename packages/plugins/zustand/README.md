# @bkbdev/plugin-zustand

Zustand state changes for the BKB desktop: which store changed, which action did it, and which
paths moved from what to what. Install it next to `@bkbdev/core`, then list it in the Babel plugin
options and restart Metro with `--reset-cache`:

```js
// babel.config.js
plugins: [['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-zustand'] }]],
```

The Babel plugin wraps your `create(...)` and `createStore(...)` calls in development builds, so
no store needs to change. Release builds never load this package. Stores are named after their
variable (`useCartStore` is shown as `cart`) and actions after the state key that holds them.

Values pass through BKB's redaction: keys that look like credentials are never shown.
