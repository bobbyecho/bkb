# @bkbdev/plugin-sqlite

SQLite for the BKB desktop: the tables of every database your app opens, read through the app's
own connection, and a log of every statement it runs. Install it next to `@bkbdev/core`, then list
it in the Babel plugin options and restart Metro with `--reset-cache`:

```js
// babel.config.js
plugins: [['@bkbdev/core/babel', { bkbPlugins: ['@bkbdev/plugin-sqlite'] }]],
```

You never choose an adapter. In development builds the Babel plugin finds the SQLite library the
project has installed and the plugin patches it: `expo-sqlite` 14 and later,
`@op-engineering/op-sqlite` 9 and later (your `open(...)` and `openAsync(...)` calls are wrapped,
like Zustand's `create`), and `react-native-sqlite-storage` 5 and later, in its callback and
promise styles. ORMs such as Drizzle, TypeORM and Kysely are covered through the driver they run
on. Release builds never load this package.

Reading a table runs only statements the plugin builds itself (the schema, `PRAGMA table_info`,
`PRAGMA index_list`, `SELECT count(*)` and a paged `SELECT *`), so BKB never writes to a database.
A read shares the app's connection: it can wait behind the app's statements, and a read made
while the app has a transaction open sees that transaction's rows. Values are shown as they are;
long text and BLOBs are cut, with their full size shown.
