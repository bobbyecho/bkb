if (!process.env.BKB_FIXTURE_NODE && process.env.BKB_LEGACY_NODE)
  process.env.BKB_FIXTURE_NODE = process.env.BKB_LEGACY_NODE;
process.argv[2] = 'rn-062';
await import('./native-probe.mjs');
