const ERROR_LINE = /Error: EISDIR: illegal operation on a directory, read/;
const CODE_FRAME_LINE = /UnableToResolveError\.buildCodeFrameMessage/;
const STACK_LINE = /^\s*at /;

export const ENTRY_NOT_FOUND_HINT =
  'Metro could not find the entry module of a bundle request. This Metro version hides its ' +
  'name behind the EISDIR error. Check the app’s debug server host and the entry name it asks for.';

// Old Metro versions read the file that asked for a module to draw a code frame, and for the
// entry of a bundle that "file" is the project folder. The read fails with EISDIR and replaces
// the real "Unable to resolve module" message. Returns a line reader that spots that stack and
// says what it means once the stack has finished printing.
export function watchEntryNotFound(
  say: (line: string) => void,
  settleMs = 300,
): (plain: string) => void {
  let inError = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (plain) => {
    if (ERROR_LINE.test(plain)) {
      inError = true;
      return;
    }
    if (!inError) return;
    if (!STACK_LINE.test(plain)) {
      inError = false;
      return;
    }
    if (CODE_FRAME_LINE.test(plain)) {
      inError = false;
      clearTimeout(timer);
      timer = setTimeout(() => say(ENTRY_NOT_FOUND_HINT), settleMs).unref();
    }
  };
}
