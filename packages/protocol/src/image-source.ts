// An image source or a message that names one, as the desktop shows it: the full text (query
// strings and inline data included; this is development data), bounded in length.
export function imageSourceLabel(text: string): string {
  return text.slice(0, 2048) || 'Image source';
}
