import type { DesktopApi } from '@bkb/protocol';

declare global {
  interface Window {
    bkb: DesktopApi;
  }
}
