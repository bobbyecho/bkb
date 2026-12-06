import { splitUrl } from './network-body';

// Chrome cuts a data URL after this many characters: the rest is the payload, not a name.
const DATA_URL_NAME_LENGTH = 20;

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

// What the Name column shows, as in Chrome's Network panel: the last path segment with the
// query, percent-decoded for reading. The host stands in when the path is empty. The full URL
// stays in the tooltip, the detail and the search.
export function requestName(url: string): string {
  if (/^data:/i.test(url))
    return url.length > DATA_URL_NAME_LENGTH ? url.slice(0, DATA_URL_NAME_LENGTH) + '...' : url;
  const { address, query } = splitUrl(url);
  const [host = '', ...path] = address.split('/');
  const segment = path.filter(Boolean).pop() ?? host;
  const name = decoded(segment + query);
  return name || url;
}
