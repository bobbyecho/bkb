import type { Connect } from './use-connect';
import { Button } from './ui/Button';

export function ConnectButton({ connect }: { connect: Connect }): React.JSX.Element {
  return (
    <Button
      size="compact"
      variant="success"
      disabled={connect.disabled}
      title={connect.reason}
      onClick={connect.start}
    >
      {connect.building ? 'Building…' : connect.connecting ? 'Connecting…' : 'Connect'}
    </Button>
  );
}
