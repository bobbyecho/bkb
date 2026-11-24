export type StepState = 'done' | 'active' | 'pending';
export interface ConnectStep {
  // Short name under the step's dot.
  label: string;
  // What is happening, shown as the card's heading while the step is active.
  title: string;
  state: StepState;
}

interface StepsInput {
  metro: 'starting' | 'ready';
  building: boolean;
  showBuild: boolean;
  awaitingApp: boolean;
  deviceName: string;
}

// The stages between pressing Connect and a verified app, in order. Metro, the optional build
// and the app launch each finish before the next one starts; waiting for the app is last.
export function connectSteps(input: StepsInput): ConnectStep[] {
  const metroDone = input.metro === 'ready';
  const opening = metroDone && !input.building && !input.awaitingApp;
  const steps: ConnectStep[] = [
    { label: 'Metro', title: 'Starting Metro…', state: metroDone ? 'done' : 'active' },
  ];
  if (input.showBuild)
    steps.push({
      label: 'Build',
      title: 'Building and installing the app…',
      state: input.building ? 'active' : 'done',
    });
  steps.push(
    {
      label: 'Open app',
      title: `Opening the app on ${input.deviceName}…`,
      state: input.awaitingApp ? 'done' : opening ? 'active' : 'pending',
    },
    {
      label: 'Connect',
      title: 'Waiting for the app to connect…',
      state: input.awaitingApp ? 'active' : 'pending',
    },
  );
  return steps;
}

// Share of the stages finished, counting the running one as half.
export function connectFraction(steps: ConnectStep[]): number {
  const score = steps.reduce(
    (sum, step) => sum + (step.state === 'done' ? 1 : step.state === 'active' ? 0.5 : 0),
    0,
  );
  return steps.length ? score / steps.length : 0;
}
