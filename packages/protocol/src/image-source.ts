export function redactImageUri(uri: string): string {
  if (/^data:/i.test(uri)) return '[redacted inline image]';
  if (/^(?:file|content|ph):/i.test(uri)) return 'Local device image';
  return (
    uri
      .replace(/([a-z][a-z0-9+.-]*:\/\/)[^/@\s]+@/gi, '$1')
      .split(/[?#]/)[0]
      ?.slice(0, 2048) || 'Image source'
  );
}
export function redactImageLabel(text: string): string {
  if (/^(?:data|file|content|ph):/i.test(text)) return redactImageUri(text);
  return text.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s]+/gi, redactImageUri).slice(0, 2048);
}
