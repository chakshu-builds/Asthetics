export type MovementKey = 'w' | 'a' | 's' | 'd';

/**
 * Safely maps keyboard event `key` values to canonical WASD movement keys.
 * Returns `null` for undefined, null, non-string, or unsupported keys
 * (such as browser autofill synthetic events, IME keys, or media keys).
 */
export function mapKeyCode(key: unknown): MovementKey | null {
  if (typeof key !== 'string' || key.length === 0) {
    return null;
  }
  const lower = key.toLowerCase();
  if (lower === 'arrowup' || lower === 'w') return 'w';
  if (lower === 'arrowdown' || lower === 's') return 's';
  if (lower === 'arrowleft' || lower === 'a') return 'a';
  if (lower === 'arrowright' || lower === 'd') return 'd';
  return null;
}

/**
 * Safely checks whether a keyboard event represents the Escape key.
 */
export function isEscapeKey(event: { key?: unknown } | null | undefined): boolean {
  return Boolean(event && typeof event.key === 'string' && event.key === 'Escape');
}
