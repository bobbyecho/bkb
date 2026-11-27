import { Button } from './ui/Button';
import { Icon } from './ui/Icon';
import { Step, Steps } from './ui/Steps';

// Shown until a project exists: what Setup does, in the order the owner will meet it.
export function SetupWelcome({ onAddProject }: { onAddProject: () => void }): React.JSX.Element {
  return (
    <div className="setup-welcome">
      <div className="setup-welcome__intro">
        <h2>Connect a React Native project</h2>
        <p>
          BKB works with React Native CLI apps and Expo development builds. Expo Go is not
          supported.
        </p>
        <Button variant="primary" onClick={onAddProject}>
          <Icon name="folder" />
          Add project
        </Button>
      </div>
      <Steps>
        <Step title="Choose the app folder">The folder that holds your package.json.</Step>
        <Step title="Review what is missing" state="waiting">
          BKB lists the pairing file, Metro and device status, and the next step to take.
        </Step>
        <Step title="Connect" state="waiting">
          Pick a device in the header and press Connect.
        </Step>
      </Steps>
    </div>
  );
}
