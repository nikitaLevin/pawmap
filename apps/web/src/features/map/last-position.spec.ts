import { afterEach, describe, expect, it, vi } from 'vitest';

import { LAST_POSITION_KEY, readLastPosition, saveLastPosition } from './last-position';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('last position', () => {
  it('saves the position rounded to two decimals (about 1 km), never the exact fix', () => {
    saveLastPosition({ latitude: 52.516_789, longitude: 13.377_712 });

    expect(JSON.parse(localStorage.getItem(LAST_POSITION_KEY) ?? 'null')).toEqual({
      latitude: 52.52,
      longitude: 13.38,
    });
  });

  it('reads back what was saved', () => {
    saveLastPosition({ latitude: 48.2, longitude: 16.37 });

    expect(readLastPosition()).toEqual({ latitude: 48.2, longitude: 16.37 });
  });

  it('returns null when nothing was saved', () => {
    expect(readLastPosition()).toBeNull();
  });

  it.each([
    ['not JSON', '{oops'],
    ['the wrong shape', '{"lat":1,"lng":2}'],
    ['a latitude out of range', '{"latitude":91,"longitude":0}'],
    ['a longitude out of range', '{"latitude":0,"longitude":181}'],
    ['extra fields', '{"latitude":1,"longitude":2,"accuracy":3}'],
  ])('ignores a stored value that is %s', (_case, stored) => {
    localStorage.setItem(LAST_POSITION_KEY, stored);

    expect(readLastPosition()).toBeNull();
  });

  it('returns null when storage is blocked (private mode, disabled site data)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });

    expect(readLastPosition()).toBeNull();
  });

  it('does not throw when storage refuses the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });

    expect(() => {
      saveLastPosition({ latitude: 1, longitude: 2 });
    }).not.toThrow();
  });
});
