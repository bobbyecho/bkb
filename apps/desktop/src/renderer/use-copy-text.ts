import { useNotify } from './ui/Notifications';
import { operationError } from './use-agent';

// Copies text and reports the result as a notification: "Copied <what>." or why it failed.
export function useCopyText(): (text: string, what: string) => void {
  const notify = useNotify();
  return (text, what) => {
    window.bkb.copyText(text).then(
      () => notify('Copied ' + what + '.'),
      (error: unknown) => notify(operationError(error), 'error'),
    );
  };
}
