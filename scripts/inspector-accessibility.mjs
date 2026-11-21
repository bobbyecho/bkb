export function findLabel(value, label) {
  if (!value || typeof value !== 'object') return;
  if (
    [value.text, value.label, value.name, value.value].includes(label) &&
    (value.bounds || value.frame)
  )
    return value;
  for (const child of Object.values(value)) {
    if (Array.isArray(child)) {
      for (const entry of child) {
        const found = findLabel(entry, label);
        if (found) return found;
      }
    } else if (child && typeof child === 'object') {
      const found = findLabel(child, label);
      if (found) return found;
    }
  }
}
