import { describe, expect, it } from 'vitest';
import {
  APP_ID,
  artifactNames,
  belongsInApp,
  builderConfig,
  chooseIdentity,
  compareOsVersions,
  parseIdentities,
  signatureProblems,
  stagePackageJson,
} from '../scripts/release/mac-package.mjs';

const LISTING = `
  1) AAAA "Apple Development: someone@example.com (ABCDE12345)"
  2) BBBB "Developer ID Application: Bobby Echo Prasetyo (TEAM123456)"
  3) CCCC "Developer ID Application: Other Team (TEAM654321)"
     3 valid identities found
`;

describe('signing identities', () => {
  it('lists only Developer ID Application certificates', () => {
    expect(parseIdentities(LISTING)).toEqual([
      'Developer ID Application: Bobby Echo Prasetyo (TEAM123456)',
      'Developer ID Application: Other Team (TEAM654321)',
    ]);
    expect(parseIdentities('0 valid identities found')).toEqual([]);
  });

  it('uses the one identity, or the one asked for', () => {
    const [mine, other] = parseIdentities(LISTING) as [string, string];
    expect(chooseIdentity([mine], undefined)).toBe(mine);
    expect(chooseIdentity([mine, other], other)).toBe(other);
  });

  it('refuses to guess between several, or to sign without a certificate', () => {
    const both = parseIdentities(LISTING);
    expect(() => chooseIdentity(both, undefined)).toThrow('BKB_SIGN_IDENTITY');
    expect(() => chooseIdentity(both, 'Developer ID Application: Nobody')).toThrow(
      'No signing identity named',
    );
    expect(() => chooseIdentity([], undefined)).toThrow('Developer ID Application');
    expect(() => chooseIdentity([], undefined)).toThrow('--unsigned');
  });
});

describe('the electron-builder configuration', () => {
  const input = {
    stage: '/stage',
    output: '/out',
    version: '1.2.3',
    electronVersion: '45.3.3',
    root: '/repo',
    hook: '/repo/scripts/release/notarize-app.cjs',
    adhocHook: '/repo/scripts/release/adhoc-sign-app.cjs',
  };
  const signed = builderConfig({ ...input, identity: 'Developer ID Application: Me (T)' });
  const unsigned = builderConfig({ ...input, identity: undefined });

  it('packages real files for both architectures as DMGs named by architecture, without a version', () => {
    expect(signed).toMatchObject({
      appId: APP_ID,
      productName: 'BKB',
      asar: false,
      electronVersion: '45.3.3',
      artifactName: 'BKB-${arch}.${ext}',
      directories: { app: '/stage', output: '/out' },
    });
    expect(signed.mac.target).toEqual([{ target: 'dmg', arch: ['arm64', 'x64'] }]);
    expect(artifactNames()).toEqual(['BKB-arm64.dmg', 'BKB-x64.dmg']);
    expect(APP_ID).toBe('dev.bkb.desktop');
  });

  it('signs with the hardened runtime, notarizes after signing and signs the DMG', () => {
    expect(signed.mac).toMatchObject({
      hardenedRuntime: true,
      identity: 'Developer ID Application: Me (T)',
      entitlements: '/repo/assets/mac/entitlements.plist',
      entitlementsInherit: '/repo/assets/mac/entitlements.plist',
    });
    expect(signed.afterSign).toBe(input.hook);
    expect(signed.dmg.sign).toBe(true);
  });

  it('skips the Developer ID and notarization for an unsigned build, and seals it ad hoc', () => {
    expect(unsigned.mac.identity).toBeNull();
    expect(unsigned.afterSign).toBe(input.adhocHook);
    expect(unsigned.dmg.sign).toBe(false);
  });
});

describe('the staged app', () => {
  it('names the entry file, version and license in its package.json', () => {
    expect(stagePackageJson({ version: '1.2.3' })).toMatchObject({
      name: 'bkb',
      productName: 'BKB',
      version: '1.2.3',
      main: 'main.cjs',
      license: 'MIT',
    });
  });

  it('leaves out source maps and the development helper', () => {
    expect(belongsInApp('main.cjs')).toBe(true);
    expect(belongsInApp('renderer/index.html')).toBe(true);
    expect(belongsInApp('main.cjs.map')).toBe(false);
    expect(belongsInApp('/x/apps/desktop/dist/darwin-process')).toBe(false);
  });
});

describe('operating system versions', () => {
  it('compares dotted versions', () => {
    expect(compareOsVersions('13.0', '13.0')).toBe(0);
    expect(compareOsVersions('13.0', '13')).toBe(0);
    expect(compareOsVersions('12.7.6', '13.0')).toBe(-1);
    expect(compareOsVersions('15.0', '14.9.9')).toBe(1);
  });
});

describe('reading a signature', () => {
  const good =
    'Authority=Developer ID Application: Me (T)\nAuthority=Developer ID Certification Authority\nCodeDirectory v=20500 size=1 flags=0x10000(runtime) hashes=1\n';

  it('accepts a Developer ID signature with the hardened runtime', () => {
    expect(signatureProblems(good)).toEqual([]);
  });

  it('flags an ad hoc signature and a missing hardened runtime', () => {
    const adHoc = 'CodeDirectory v=20400 size=1 flags=0x2(adhoc) hashes=1\nSignature=adhoc\n';
    expect(signatureProblems(adHoc)).toHaveLength(2);
    expect(signatureProblems(good.replace('0x10000(runtime)', '0x0(none)'))).toEqual([
      'The hardened runtime is not enabled.',
    ]);
  });
});
