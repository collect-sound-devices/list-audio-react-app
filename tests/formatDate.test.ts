import { describe, expect, it } from 'vitest';
import { formatElapsed } from '@/src/utils/formatDate';

describe('formatElapsed', () => {
  it.each([
    [0, '0:00'],
    [999, '0:00'],
    [59_000, '0:59'],
    [61_000, '1:01'],
    [17 * 60_000, '17:00'],
  ])('formats %i ms as %s', (ms, expected) => {
    expect(formatElapsed(ms)).toBe(expected);
  });
});
