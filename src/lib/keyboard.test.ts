import { describe, expect, it } from 'vitest';
import { isEscapeKey, mapKeyCode } from './keyboard';

describe('keyboard input normalization and safety', () => {
  it('maps WASD and Arrow keys case-insensitively', () => {
    expect(mapKeyCode('w')).toBe('w');
    expect(mapKeyCode('W')).toBe('w');
    expect(mapKeyCode('a')).toBe('a');
    expect(mapKeyCode('A')).toBe('a');
    expect(mapKeyCode('s')).toBe('s');
    expect(mapKeyCode('S')).toBe('s');
    expect(mapKeyCode('d')).toBe('d');
    expect(mapKeyCode('D')).toBe('d');

    expect(mapKeyCode('ArrowUp')).toBe('w');
    expect(mapKeyCode('arrowup')).toBe('w');
    expect(mapKeyCode('ArrowDown')).toBe('s');
    expect(mapKeyCode('ArrowLeft')).toBe('a');
    expect(mapKeyCode('ArrowRight')).toBe('d');
  });

  it('safely ignores undefined, null, empty, and malformed inputs without throwing', () => {
    expect(mapKeyCode(undefined)).toBeNull();
    expect(mapKeyCode(null)).toBeNull();
    expect(mapKeyCode('')).toBeNull();
    expect(mapKeyCode(123)).toBeNull();
    expect(mapKeyCode({})).toBeNull();
    expect(mapKeyCode([])).toBeNull();
    expect(mapKeyCode(true)).toBeNull();
  });

  it('ignores unsupported or synthetic key names', () => {
    expect(mapKeyCode('Unidentified')).toBeNull();
    expect(mapKeyCode('Dead')).toBeNull();
    expect(mapKeyCode('Shift')).toBeNull();
    expect(mapKeyCode('Enter')).toBeNull();
    expect(mapKeyCode('Escape')).toBeNull();
  });

  it('safely detects Escape key on valid and malformed event objects', () => {
    expect(isEscapeKey({ key: 'Escape' })).toBe(true);
    expect(isEscapeKey({ key: 'Enter' })).toBe(false);
    expect(isEscapeKey({ key: undefined })).toBe(false);
    expect(isEscapeKey(null)).toBe(false);
    expect(isEscapeKey(undefined)).toBe(false);
  });
});
