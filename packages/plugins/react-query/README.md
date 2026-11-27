# @bkbdev/plugin-react-query

React Query for the BKB desktop: the query cache as it is now (status, observers, last update), a
timeline of fetches, invalidations, mutations, window focus and network returns, and Refetch and
Invalidate for one query. Install it next to `@bkbdev/core`, then list it in the Babel plugin options
and restart Metro with `--reset-cache`:

```js
// babel.config.js
plugins: [['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-react-query'] }]],
```

The Babel plugin wraps your `new QueryClient(...)` calls in development builds, so nothing in
your app changes. Release builds never load this package. Works with `react-query` 3 and
`@tanstack/react-query` 4 and 5. Query data and mutation variables pass through BKB's redaction:
keys that look like credentials are never shown.
