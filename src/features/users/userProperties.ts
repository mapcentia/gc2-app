/** Editor text for a user's stored `properties` (free-form JSON; tolerates a legacy JSON-string encoding). */
export function propertiesToText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  let v = value;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      // a plain string value — keep as is
    }
  }
  return JSON.stringify(v, null, 2);
}

/** Parse editor text into the `properties` value to send; blank text clears it (null). Throws on invalid JSON. */
export function textToProperties(text: string): unknown {
  if (!text.trim()) return null;
  return JSON.parse(text);
}

/** True when the text is blank or a non-empty JSON object/array — the only shapes the API stores as `properties`. */
export function isPropertiesText(text: string): boolean {
  if (!text.trim()) return true;
  try {
    const v = JSON.parse(text);
    return typeof v === 'object' && v !== null && Object.keys(v).length > 0;
  } catch {
    return false;
  }
}

/**
 * The `properties` part of a save payload. Unchanged text sends nothing, so the API leaves
 * the stored value untouched; clearing a stored value sends null.
 */
export function propertiesChange(text: string, stored: unknown): { properties?: unknown } {
  if (text.trim() === propertiesToText(stored).trim()) return {};
  return { properties: textToProperties(text) };
}
