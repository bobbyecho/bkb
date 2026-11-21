process.env.BKB_ELEMENT_INSPECTOR = '1';
process.env.BKB_INSPECTOR_ACCEPTANCE = '1';
await import('./preview-desktop-smoke.mjs');
