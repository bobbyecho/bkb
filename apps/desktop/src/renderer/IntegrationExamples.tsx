import { useState } from 'react';
import type { Project } from '@bkb/protocol';
import { Button } from './ui/Button';
import { Disclosure, PanelSection } from './ui/Layout';
import { operationError } from './use-agent';

const setupExample = `// babel.config.js
plugins: ['@bkb/core/babel'],

// index.js (the first import)
import '@bkb/core/register';`;
const loggingExample = `import { getLogger } from '@bkb/core';

getLogger().channel('app').log('connected', { ready: true });`;
const storageExample = `import AsyncStorage from '@react-native-async-storage/async-storage';
import { createStorageDiagnostics, createAsyncStorageProvider } from '@bkb/core/storage';
import configuration from './bkb.config.json';

export const storage = createStorageDiagnostics({
  ...configuration,
  enabled: __DEV__ && configuration.enabled,
  app: { ...configuration.app, name: configuration.app.name + ' Storage' },
}, [{
  provider: createAsyncStorageProvider(AsyncStorage, 'Application'),
  version: require('@react-native-async-storage/async-storage/package.json').version,
  enumeration: 'native-all-keys',
}]);`;
function imagesExample(expo: boolean): string {
  return `import { Image, ImageBackground, Platform } from 'react-native';
${expo ? "import { Image as ExpoImage } from 'expo-image';\n" : ''}import { createImageDiagnostics } from '@bkb/core/images';
import { createTrackedImage } from '@bkb/core/images/react';
import configuration from './bkb.config.json';

export const images = createImageDiagnostics({
  ...configuration,
  enabled: __DEV__ && configuration.enabled,
  app: { ...configuration.app, name: configuration.app.name + ' Images' },
}, [
  { providerId: 'react-native-image', version: require('react-native/package.json').version, platform: Platform.OS },
${expo ? "  { providerId: 'expo-image', version: require('expo-image/package.json').version, platform: Platform.OS },\n" : ''}]);
export const DebugImage = createTrackedImage(Image, images);
export const DebugBackground = createTrackedImage(ImageBackground, images);
${expo ? "export const DebugExpoImage = createTrackedImage(ExpoImage, images, 'expo-image');\n" : ''}`;
}
export function IntegrationExamples({ project }: { project: Project }): React.JSX.Element {
  return (
    <PanelSection aria-label="Development integration examples">
      <h2>Initialize the development integration</h2>
      <p>
        Install the packed @bkb/core package in your app, add the Babel plugin and the first import
        below, then connect the project in BKB: it writes bkb.config.json (keep it out of version
        control). Restart Metro with --reset-cache once.
      </p>
      <SetupExample label="Setup" code={setupExample} />
      <SetupExample label="Logging example" code={loggingExample} />
      <p>
        Storage is optional and read-only. Install an AsyncStorage version compatible with your app
        and rebuild its native development binary. Register once outside render, then select the
        separate Storage runtime. Keys use bounded, best-effort enumeration; values are read on
        selection.
      </p>
      <SetupExample label="Storage example" code={storageExample} />
      <p>
        Optional Images capture currently requires explicit wrappers. Create these components once
        outside render, then use DebugImage or DebugBackground where capture is needed. Choose the
        separate Images connection in App / runtime; its device/Metro association is not inferred.
      </p>
      <SetupExample label="RN Images example" code={imagesExample(false)} />
      {project.framework === 'expo' && (
        <>
          <p>
            For Expo Image, install the version compatible with your Expo SDK and rebuild the
            app-specific development binary before using this example. Expo Go is unsupported.
          </p>
          <SetupExample label="Expo Images example" code={imagesExample(true)} />
        </>
      )}
      <p className="muted">
        Image wrappers and logging remain independent. Automatic image registration, native binding,
        Native Logs and Metro process-output ingestion are still planned.
      </p>
    </PanelSection>
  );
}
function SetupExample({ label, code }: { label: string; code: string }): React.JSX.Element {
  const [message, setMessage] = useState('');
  const copy = async (): Promise<void> => {
    try {
      await window.bkb.copyText(code);
      setMessage('Example copied.');
    } catch (error) {
      setMessage(operationError(error));
    }
  };
  return (
    <Disclosure label={label}>
      <div className="ui-example">
        <pre>{code}</pre>
        <Button
          onClick={() => {
            void copy();
          }}
        >
          Copy {label}
        </Button>
        {message && <p role="status">{message}</p>}
      </div>
    </Disclosure>
  );
}
