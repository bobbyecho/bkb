export interface CliOptions {
  command: string | undefined;
  directory: string | undefined;
  json: boolean;
  yes: boolean;
  dryRun: boolean;
  force: boolean;
  check: boolean;
  help: boolean;
  version: boolean;
  unknown: string[];
}

const FLAGS: Record<string, keyof CliOptions> = {
  '--json': 'json',
  '--yes': 'yes',
  '-y': 'yes',
  '--dry-run': 'dryRun',
  '--force': 'force',
  '--check': 'check',
  '--help': 'help',
  '-h': 'help',
  '--version': 'version',
  '-v': 'version',
};

// No util.parseArgs: it needs Node 18, and this tool runs on Node 14.
export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = {
    command: undefined,
    directory: undefined,
    json: false,
    yes: false,
    dryRun: false,
    force: false,
    check: false,
    help: false,
    version: false,
    unknown: [],
  };
  const positional: string[] = [];
  for (const argument of argv) {
    const flag = FLAGS[argument];
    if (
      flag === 'json' ||
      flag === 'yes' ||
      flag === 'dryRun' ||
      flag === 'force' ||
      flag === 'check'
    )
      options[flag] = true;
    else if (flag === 'help' || flag === 'version') options[flag] = true;
    else if (argument.startsWith('-')) options.unknown.push(argument);
    else positional.push(argument);
  }
  options.command = positional[0];
  options.directory = positional[1];
  return options;
}
