const ANSI_COLOR = new RegExp(String.fromCharCode(27) + '\\[[0-9;]*m', 'g');

// A line Metro's terminal prints for the app's own console call: " LOG  message",
// " INFO  message", " WARN  message" (a level, then two spaces). Metro's and the CLI's own
// notices use other shapes, so they do not match.
export function isForwardedClientLog(line: string): boolean {
  return /^\s?(LOG|INFO|WARN|ERROR|DEBUG)\s{2,}\S/.test(line.replace(ANSI_COLOR, ''));
}

// The SDK's console capture reports under this channel. When a project's retained events
// include it, the same console calls also arrive as forwarded Metro lines.
export const CONSOLE_CAPTURE_CHANNEL = 'console-fallback';
