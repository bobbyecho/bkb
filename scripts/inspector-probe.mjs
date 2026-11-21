if (!['rn-070', 'expo-058'].includes(process.argv[2]))
  throw new Error('Choose rn-070 or expo-058. The legacy JSC inspector transport is not verified.');
process.env.BKB_INSPECTOR_PROBE = '1';
process.env.BKB_INSPECTOR_PREVIEW = '1';
await import('./native-probe.mjs');
