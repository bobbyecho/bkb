import type {
  AgentSnapshot,
  Project,
  RegistryCapability,
  RuntimeCapabilityName,
} from '@bkb/protocol';
import { PanelSection } from './ui/Layout';
import { StatusBadge } from './ui/StatusBadge';
import { capabilityLabels } from './RuntimeCapabilities';
function summary(
  snapshot: AgentSnapshot,
  workspaceId: string,
  tool: RuntimeCapabilityName,
): RegistryCapability {
  const reports = (snapshot.registry?.runtimes ?? [])
    .filter((runtime) => runtime.workspaceId === workspaceId)
    .map((runtime) => runtime.capabilities[tool]);
  const usable =
    reports.find((report) => report.status === 'available') ??
    reports.find((report) => report.status === 'limited');
  return (
    usable ??
    reports[0] ?? {
      status: 'unavailable',
      cause: 'not-negotiated',
      reason: 'No current runtime has reported this capability.',
    }
  );
}
export function ConnectionCoverage({
  project,
  snapshot,
}: {
  project: Project;
  snapshot: AgentSnapshot;
}): React.JSX.Element {
  const workspace = snapshot.registry?.workspaces.find(
    (workspace) => workspace.workspaceId === project.workspaceId,
  );
  const tools: RuntimeCapabilityName[] = [
    'console',
    'refresh',
    'images',
    'storage',
    'nativeLogs',
    'inspector',
    'network',
    'reRenders',
    'stateStores',
    'queryCache',
  ];
  return (
    <PanelSection aria-label="Available tool coverage">
      <h2>Available tool coverage</h2>
      <p>
        Workspace summary. Inspect each app connection for its exact tool capabilities. Separate
        connections are not merged by name.
      </p>
      <dl>
        {tools.map((tool) => (
          <CapabilitySummary
            key={tool}
            label={capabilityLabels[tool]}
            report={summary(snapshot, project.workspaceId, tool)}
          />
        ))}
        {workspace && (
          <>
            <CapabilitySummary label="Assets" report={workspace.capabilities.assets} />
            <CapabilitySummary
              label="Bundle Analysis"
              report={workspace.capabilities.bundleAnalysis}
            />
          </>
        )}
      </dl>
    </PanelSection>
  );
}
function CapabilitySummary({
  label,
  report,
}: {
  label: string;
  report: RegistryCapability;
}): React.JSX.Element {
  return (
    <>
      <dt>{label}</dt>
      <dd>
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
        </StatusBadge>{' '}
        {report.reason}
      </dd>
    </>
  );
}
