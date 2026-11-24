import { runtimeCapabilityNames } from '@bkb/protocol';
import type { RuntimeIdentity, RuntimeCapabilityName } from '@bkb/protocol';
import { Disclosure } from './ui/Layout';
import { DataTable } from './ui/DataTable';
import { StatusBadge } from './ui/StatusBadge';
export const capabilityLabels: Record<RuntimeCapabilityName, string> = {
  console: 'Console',
  refresh: 'Refresh',
  images: 'Images',
  storage: 'Storage',
  assetRegistration: 'Runtime asset registration',
  nativeBinding: 'Device/process binding',
  nativeLogs: 'Native Logs',
  inspector: 'Element inspector',
  network: 'Network',
  reRenders: 'Re-renders',
  stateStores: 'Zustand',
  queryCache: 'React Query',
};
export function RuntimeCapabilities({
  runtime,
}: {
  runtime: RuntimeIdentity | undefined;
}): React.JSX.Element {
  if (!runtime) return <p>Capabilities have not been reported for this connection.</p>;
  return (
    <Disclosure label="Identity and tool capabilities">
      <dl>
        <dt>Connection generation</dt>
        <dd className="code path">{runtime.connectionGeneration ?? 'Not reported'}</dd>
        <dt>Runtime identity</dt>
        <dd className="code path">{runtime.runtimeId}</dd>
        <dt>Application ID (reported)</dt>
        <dd>{runtime.declaredAppId || 'Unknown'}</dd>
        <dt>Capability handshake</dt>
        <dd>
          {runtime.capabilityVersion === 1
            ? 'Version 1'
            : 'Legacy connection; no capability version declared'}
        </dd>
        <dt>Environment (reported)</dt>
        <dd>
          {runtime.metadata
            ? Object.entries(runtime.metadata)
                .map(([key, value]) => key + ': ' + value)
                .join(', ')
            : 'Unknown; workspace versions are not runtime evidence.'}
        </dd>
        <dt>Native ownership</dt>
        <dd>
          {runtime.native.status === 'verified'
            ? `${runtime.native.binding.platform} · ${runtime.native.deviceId} · PID ${runtime.native.binding.pid}`
            : 'Unbound; device selection is not process ownership.'}
        </dd>
        {runtime.native.status === 'verified' && (
          <>
            <dt>Process generation</dt>
            <dd className="code path">{runtime.native.processGenerationId}</dd>
          </>
        )}
      </dl>
      <DataTable
        caption="Runtime capabilities"
        headers={['Tool', 'Status', 'Coverage']}
        layout="details"
      >
        {runtimeCapabilityNames.map((name) => {
          const report = runtime.capabilities[name];
          return (
            <tr key={name}>
              <td>{capabilityLabels[name]}</td>
              <td>
                <StatusBadge
                  tone={
                    report.status === 'available'
                      ? 'success'
                      : report.status === 'limited'
                        ? 'warning'
                        : 'neutral'
                  }
                >
                  {report.status}
                </StatusBadge>
              </td>
              <td>{report.reason}</td>
            </tr>
          );
        })}
      </DataTable>
    </Disclosure>
  );
}
